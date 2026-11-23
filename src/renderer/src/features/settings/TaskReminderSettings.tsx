import { useId, useState } from 'react'
import { Plus, RotateCcw, Trash2 } from 'lucide-react'
import {
  DEFAULT_TASK_REMINDERS,
  type TaskReminderOption,
  type TaskReminderPreferences
} from '../../../../shared/preferences'
import { Button, ContentSection, Input, SelectPicker, Switch } from '../../components/ui'
import { usePreferences } from './preferencesContext'

const presetMinutes = [5, 30, 60, 300]

function formatReminder(minutes: number): string {
  const hours = Math.floor(minutes / 60)
  const remainingMinutes = minutes % 60
  const parts: string[] = []
  if (hours > 0) parts.push(`${hours} ${hours === 1 ? 'hora' : 'horas'}`)
  if (remainingMinutes > 0)
    parts.push(`${remainingMinutes} ${remainingMinutes === 1 ? 'minuto' : 'minutos'}`)
  return parts.join(' e ')
}

function ReminderGroup({
  title,
  kind,
  options,
  onChange
}: {
  title: string
  kind: keyof TaskReminderPreferences
  options: TaskReminderOption[]
  onChange: (options: TaskReminderOption[]) => void
}): React.JSX.Element {
  const inputId = useId()
  const [amount, setAmount] = useState('15')
  const [unit, setUnit] = useState<'minutes' | 'hours'>('minutes')
  const [validationError, setValidationError] = useState('')

  function setEnabled(minutes: number, enabled: boolean): void {
    onChange(
      options
        .map((option) => (option.minutes === minutes ? { ...option, enabled } : option))
        .sort((a, b) => a.minutes - b.minutes)
    )
  }

  function addCustomReminder(event: React.FormEvent<HTMLFormElement>): void {
    event.preventDefault()
    const enteredAmount = Number(amount)
    const minutes = enteredAmount * (unit === 'hours' ? 60 : 1)
    if (
      !Number.isSafeInteger(enteredAmount) ||
      enteredAmount < 1 ||
      !Number.isSafeInteger(minutes)
    ) {
      setValidationError('Informe um número inteiro maior que zero.')
      return
    }
    if (options.some((option) => option.minutes === minutes)) {
      setValidationError('Esse intervalo já está na lista.')
      return
    }
    onChange([...options, { minutes, enabled: true }].sort((a, b) => a.minutes - b.minutes))
    setValidationError('')
  }

  return (
    <section className="task-reminder-group" aria-labelledby={`${inputId}-title`}>
      <h3 className="preference-label" id={`${inputId}-title`}>
        {title}
      </h3>
      <p className="setting-description">
        A notificação no horário do evento é sempre enviada. Configure os lembretes antecipados:
      </p>
      <div className="task-reminder-options">
        {options.map((option) => {
          const preset = presetMinutes.includes(option.minutes)
          return (
            <div className="task-reminder-option" key={option.minutes}>
              <Switch
                checked={option.enabled}
                onChange={(enabled) => setEnabled(option.minutes, enabled)}
              >
                {preset
                  ? `Avisar ${formatReminder(option.minutes)} antes`
                  : `Personalizado: ${formatReminder(option.minutes)} antes`}
              </Switch>
              {!preset && (
                <Button
                  variant="ghost"
                  className="settings-icon-button"
                  type="button"
                  iconOnly
                  data-sound="delete"
                  aria-label={`Remover lembrete personalizado de ${formatReminder(option.minutes)}`}
                  title="Remover lembrete"
                  onClick={() =>
                    onChange(options.filter((item) => item.minutes !== option.minutes))
                  }
                >
                  <Trash2 size={14} />
                </Button>
              )}
            </div>
          )
        })}
      </div>
      <form className="task-reminder-add-form" onSubmit={addCustomReminder}>
        <label className="sr-only" htmlFor={`${inputId}-amount`}>
          Quantidade do lembrete personalizado para {kind === 'start' ? 'início' : 'prazo'}
        </label>
        <Input
          id={`${inputId}-amount`}
          type="number"
          min="1"
          step="1"
          value={amount}
          aria-label={`Quantidade em ${kind === 'start' ? 'lembretes de início' : 'lembretes de prazo'}`}
          onChange={(event) => {
            setAmount(event.target.value)
            setValidationError('')
          }}
        />
        <SelectPicker
          label={`Unidade do lembrete de ${kind === 'start' ? 'início' : 'prazo'}`}
          value={unit}
          options={[
            { value: 'minutes', label: 'Minutos' },
            { value: 'hours', label: 'Horas' }
          ]}
          onChange={(value) => setUnit(value as 'minutes' | 'hours')}
        />
        <Button type="submit" variant="secondary">
          <Plus size={14} />
          Adicionar
        </Button>
      </form>
      {validationError && (
        <p className="setting-feedback error" role="alert">
          {validationError}
        </p>
      )}
    </section>
  )
}

function copyDefaultReminders(): TaskReminderPreferences {
  return {
    start: DEFAULT_TASK_REMINDERS.start.map((option) => ({ ...option })),
    due: DEFAULT_TASK_REMINDERS.due.map((option) => ({ ...option }))
  }
}

export function TaskReminderSettings(): React.JSX.Element {
  const { preferences, saving, save } = usePreferences()
  const reminders = preferences.taskReminders

  function update(kind: keyof TaskReminderPreferences, options: TaskReminderOption[]): void {
    void save({
      ...preferences,
      taskReminders: {
        ...reminders,
        [kind]: options
      }
    })
  }

  return (
    <ContentSection title="Lembretes de atividades" className="settings-content-section">
      <p className="setting-description">
        Receba notificações sobre o início e o prazo das atividades. Os intervalos personalizados
        podem ser definidos em minutos ou horas.
      </p>
      <ReminderGroup
        title="Início da atividade"
        kind="start"
        options={reminders.start}
        onChange={(options) => update('start', options)}
      />
      <ReminderGroup
        title="Vencimento da atividade"
        kind="due"
        options={reminders.due}
        onChange={(options) => update('due', options)}
      />
      <div className="preference-actions">
        <Button
          type="button"
          variant="outline"
          disabled={saving}
          onClick={() => void save({ ...preferences, taskReminders: copyDefaultReminders() })}
        >
          <RotateCcw size={14} />
          Restaurar padrão
        </Button>
      </div>
    </ContentSection>
  )
}
