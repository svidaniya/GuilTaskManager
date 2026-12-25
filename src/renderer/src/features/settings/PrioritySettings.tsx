import { useState } from 'react'
import {
  DEFAULT_PREFERENCES,
  PRIORITIES,
  validatePreferences,
  type Preferences
} from '../../../../shared/preferences'
import { Button, ColorPicker, ContentSection, Input } from '../../components/ui'
import { usePreferences } from './preferencesContext'
import { tr } from '../../../../shared/i18n'

export function PrioritySettings(): React.JSX.Element {
  const { preferences, saving, save } = usePreferences()
  const [draft, setDraft] = useState(preferences.priorities)
  const [feedback, setFeedback] = useState('')
  const dirty = JSON.stringify(draft) !== JSON.stringify(preferences.priorities)

  function change(
    id: keyof Preferences['priorities'],
    patch: Partial<Preferences['priorities'][typeof id]>
  ): void {
    setDraft((current) => ({ ...current, [id]: { ...current[id], ...patch } }))
    setFeedback('')
  }

  async function commit(next: Preferences['priorities']): Promise<void> {
    if (await save({ ...preferences, priorities: next })) {
      setDraft(validatePreferences({ ...preferences, priorities: next }).priorities)
      setFeedback(tr('prioritySettings.prioridadesSalvas'))
    }
  }

  return (
    <ContentSection title={tr('prioritySettings.prioridades')} className="settings-content-section">
      <p className="setting-description">{tr('prioritySettings.personalizeNomesECoresA')}</p>
      {PRIORITIES.map((id, index) => (
        <div className="priority-setting-row" key={id}>
          <span className="preference-label">{tr('prioritySettings.nivel', { v: index + 1 })}</span>
          <Input
            aria-label={tr('prioritySettings.nomeDaPrioridadeDeNivel', { v: index + 1 })}
            value={draft[id].label}
            maxLength={40}
            onChange={(event) => change(id, { label: event.target.value })}
          />
          <ColorPicker
            label={tr('prioritySettings.corDaPrioridadeDeNivel', { v: index + 1 })}
            value={draft[id].color}
            onChange={(color) => change(id, { color })}
          />
        </div>
      ))}
      <div className="preference-actions">
        <Button
          type="button"
          data-sound="confirm"
          disabled={saving || !dirty}
          onClick={() => void commit(draft)}
        >
          {tr('prioritySettings.salvarPrioridades')}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={
            saving || JSON.stringify(draft) === JSON.stringify(DEFAULT_PREFERENCES.priorities)
          }
          onClick={() => {
            setDraft(DEFAULT_PREFERENCES.priorities)
            setFeedback(tr('prioritySettings.padroesCarregadosSalveParaAplicar'))
          }}
        >
          {tr('prioritySettings.restaurarPadroes')}
        </Button>
      </div>
      {dirty && (
        <p className="setting-description">
          {tr('prioritySettings.haAlteracoesDePrioridadesAinda')}
        </p>
      )}
      {feedback && (
        <p className="setting-feedback" role="status">
          {feedback}
        </p>
      )}
    </ContentSection>
  )
}
