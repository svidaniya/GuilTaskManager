import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  DEFAULT_PREFERENCES,
  PREFERENCES_KEY,
  PRIORITIES,
  validatePreferences,
  type Preferences,
  type WorkspaceBackgroundImage
} from '../../../../shared/preferences'
import { readablePriorityColor } from '../../../../shared/preferenceColors'
import { readTaskOrganization } from '../tasks/organizeTasks'
import { setUiSoundsEnabledAndVolume } from '../../components/uiSounds'
import { prepareBackgroundImage } from './prepareBackgroundImage'

import { PreferencesContext } from './preferencesContext'

export function PreferencesProvider({
  children
}: {
  children: React.ReactNode
}): React.JSX.Element {
  const [preferences, setPreferences] = useState(DEFAULT_PREFERENCES)
  const [loaded, setLoaded] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const busy = useRef(false)
  const pendingSave = useRef<Preferences | null>(null)

  useEffect(() => {
    let cancelled = false
    async function load(): Promise<void> {
      try {
        const stored = await window.api.storage.get(PREFERENCES_KEY)
        let next: Preferences
        if (stored === null) {
          const theme = await window.api.storage.get('appearance.theme')
          next = {
            ...DEFAULT_PREFERENCES,
            theme: theme === 'light' ? 'light' : 'dark',
            taskOrganization: readTaskOrganization()
          }
        } else {
          const validated = validatePreferences(stored)
          const hasStoredOrganization =
            typeof stored === 'object' &&
            stored !== null &&
            Object.hasOwn(stored, 'taskOrganization')
          next = hasStoredOrganization
            ? validated
            : { ...validated, taskOrganization: readTaskOrganization() }
        }
        let preferencesNeedMigration = false
        if (next.workspaceMusicCustomUrl?.startsWith('file:')) {
          const legacyMusicName = next.workspaceMusicCustomName
          const migratedMusic = await window.api.app.resolveLegacyWorkspaceMusic(
            next.workspaceMusicCustomUrl
          )
          next = {
            ...next,
            workspaceMusicCustomUrl: migratedMusic?.url ?? null,
            workspaceMusicCustomName: migratedMusic ? legacyMusicName : null
          }
          preferencesNeedMigration = true
        }
        const migratedBackgroundImages: WorkspaceBackgroundImage[] = []
        for (const image of next.workspaceBackgroundImages) {
          if (!image.source.startsWith('data:image/')) {
            migratedBackgroundImages.push(image)
            continue
          }
          try {
            const [header, payload] = image.source.split(',', 2)
            const mimeType = /^data:(image\/(?:png|jpeg|webp));base64$/i.exec(header)?.[1]
            if (!mimeType || !payload) throw new Error('Invalid stored image')
            const binary = atob(payload)
            const bytes = new Uint8Array(binary.length)
            for (let index = 0; index < binary.length; index++)
              bytes[index] = binary.charCodeAt(index)
            const prepared = await prepareBackgroundImage(new Blob([bytes], { type: mimeType }))
            migratedBackgroundImages.push(
              await window.api.app.importWorkspaceBackgroundImage(
                prepared.dataUrl,
                image.name
              )
            )
            preferencesNeedMigration = true
          } catch {
            migratedBackgroundImages.push(image)
          }
        }
        if (preferencesNeedMigration) {
          next = { ...next, workspaceBackgroundImages: migratedBackgroundImages }
          await window.api.storage.set(PREFERENCES_KEY, next)
        }
        if (!cancelled) {
          setUiSoundsEnabledAndVolume(next.uiSoundsEnabled, next.uiSoundsVolume)
          setPreferences(next)
          setLoaded(true)
          setError('')
        }
      } catch (cause) {
        if (!cancelled)
          setError(
            cause instanceof Error ? cause.message : 'Não foi possível carregar as preferências.'
          )
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [attempt])

  useLayoutEffect(() => {
    const root = document.documentElement
    root.dataset.theme = preferences.theme
    root.dataset.density = preferences.density
    root.dataset.reduceMotion = String(preferences.reduceMotion)
    if (preferences.primaryColor) {
      root.style.setProperty('--primary', preferences.primaryColor)
      root.style.setProperty('--primary-soft', `${preferences.primaryColor}1c`)
      root.style.setProperty('--primary-border', `${preferences.primaryColor}4d`)
    } else {
      root.style.removeProperty('--primary')
      root.style.removeProperty('--primary-soft')
      root.style.removeProperty('--primary-border')
    }
    for (const id of PRIORITIES)
      root.style.setProperty(
        `--priority-${id.toLowerCase()}`,
        readablePriorityColor(preferences.priorities[id].color, preferences.theme)
      )
  }, [preferences])

  async function save(next: Preferences): Promise<boolean> {
    if (!loaded) return false
    const colorOnly = (Object.keys(next) as (keyof Preferences)[]).every(
      (key) => key === 'primaryColor' || key === 'customPrimaryColors' || next[key] === preferences[key]
    )
    const validated = validatePreferences(next)
    if (busy.current) {
      pendingSave.current = validated
      setPreferences(validated)
      return true
    }
    busy.current = true
    if (!colorOnly) setSaving(true)
    try {
      await window.api.storage.set(PREFERENCES_KEY, validated)
      setPreferences(validated)
      setError('')
      return true
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível salvar as preferências.')
      return false
    } finally {
      busy.current = false
      if (pendingSave.current) {
        const queued = pendingSave.current
        pendingSave.current = null
        void save(queued)
      } else {
        setSaving(false)
      }
    }
  }

  return (
    <PreferencesContext.Provider
      value={{
        preferences,
        loaded,
        saving,
        error,
        save,
        reload: () => setAttempt((value) => value + 1)
      }}
    >
      {children}
    </PreferencesContext.Provider>
  )
}
