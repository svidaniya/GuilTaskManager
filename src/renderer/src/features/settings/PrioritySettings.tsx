import { useState } from 'react'
import {
  DEFAULT_PREFERENCES,
  PRIORITIES,
  validatePreferences,
  type Preferences
} from '../../../../shared/preferences'
import { Button, ColorPicker, ContentSection, Input } from '../../components/ui'
import { usePreferences } from './preferencesContext'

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
      setFeedback('Prioridades salvas.')
    }
  }

  return (
    <ContentSection title="Prioridades" className="settings-content-section">
      <p className="setting-description">
        Personalize nomes e cores. A ordem de urgência e as prioridades atribuídas às tarefas são
        preservadas.
      </p>
      {PRIORITIES.map((id, index) => (
        <div className="priority-setting-row" key={id}>
          <span className="preference-label">Nível {index + 1}</span>
          <Input
            aria-label={`Nome da prioridade de nível ${index + 1}`}
            value={draft[id].label}
            maxLength={40}
            onChange={(event) => change(id, { label: event.target.value })}
          />
          <ColorPicker
            label={`Cor da prioridade de nível ${index + 1}`}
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
          Salvar prioridades
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={
            saving || JSON.stringify(draft) === JSON.stringify(DEFAULT_PREFERENCES.priorities)
          }
          onClick={() => {
            setDraft(DEFAULT_PREFERENCES.priorities)
            setFeedback('Padrões carregados. Salve para aplicar.')
          }}
        >
          Restaurar padrões
        </Button>
      </div>
      {dirty && (
        <p className="setting-description">Há alterações de prioridades ainda não salvas.</p>
      )}
      {feedback && (
        <p className="setting-feedback" role="status">
          {feedback}
        </p>
      )}
    </ContentSection>
  )
}
