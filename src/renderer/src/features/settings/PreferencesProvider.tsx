import { data as apiData } from '../../api/data'
import { applyCustomCursor } from './cursors'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  DEFAULT_PREFERENCES,
  PREFERENCES_KEY,
  PRIORITIES,
  validatePreferences,
  type Preferences
} from '../../../../shared/preferences'
import { readablePriorityColor } from '../../../../shared/preferenceColors'
import { setUiSoundsEnabledAndVolume } from '../../components/uiSounds'

import { PreferencesContext } from './preferencesContext'
import { tr } from '../../../../shared/i18n'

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
        const stored = await apiData.storage.get(PREFERENCES_KEY)
        const next = stored === null ? DEFAULT_PREFERENCES : validatePreferences(stored)
        if (!cancelled) {
          setUiSoundsEnabledAndVolume(next.uiSoundsEnabled, next.uiSoundsVolume)
          setPreferences(next)
          setLoaded(true)
          setError('')
        }
      } catch (cause) {
        if (!cancelled)
          setError(
            cause instanceof Error
              ? cause.message
              : tr('preferencesProvider.naoFoiPossivelCarregarAs')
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
    applyCustomCursor(preferences.customCursor, preferences.primaryColor)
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
      (key) =>
        key === 'primaryColor' || key === 'customPrimaryColors' || next[key] === preferences[key]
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
      await apiData.storage.set(PREFERENCES_KEY, validated)
      setPreferences(validated)
      setError('')
      return true
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : tr('preferencesProvider.naoFoiPossivelSalvarAs')
      )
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
