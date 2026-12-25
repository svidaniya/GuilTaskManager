import { createContext, useContext } from 'react'
import type { Preferences } from '../../../../shared/preferences'
import { displayName, tr } from '../../../../shared/i18n'

export interface PreferencesContextValue {
  preferences: Preferences
  loaded: boolean
  saving: boolean
  error: string
  save: (next: Preferences) => Promise<boolean>
  reload: () => void
}

export const PreferencesContext = createContext<PreferencesContextValue | null>(null)

export function usePreferences(): PreferencesContextValue {
  const context = useContext(PreferencesContext)
  if (!context) throw new Error(tr('preferencesContext.preferencesproviderAusente'))
  return context
}

export function usePriorityLabel(): (id: string | null) => string {
  const { preferences } = usePreferences()
  return (id) =>
    id && Object.hasOwn(preferences.priorities, id)
      ? displayName(preferences.priorities[id as keyof Preferences['priorities']].label)
      : (id ?? tr('preferencesContext.semPrioridade'))
}
