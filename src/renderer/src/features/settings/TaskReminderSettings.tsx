import { useId, useState } from 'react'
import { Plus, RotateCcw, Trash2 } from 'lucide-react'
import {
  DEFAULT_TASK_REMINDERS,
  type TaskReminderOption,
  type TaskReminderPreferences
} from '../../../../shared/preferences'
import { Button, ContentSection, Input, SelectPicker, Switch } from '../../components/ui'
import { usePreferences } from './preferencesContext'
import { tr } from '../../../../shared/i18n'

const presetMinutes = [5, 30, 60, 300]

function formatReminder(minutes: number): string {
  const hours = Math.floor(minutes / 60)
  const remainingMinutes = minutes % 60
  const parts: string[] = []
  if (hours > 0)
    parts.push(`${hours} ${hours === 1 ? tr('ui.hora3') : tr('taskReminderSettings.horas')}`)
  if (remainingMinutes > 0)
    parts.push(
      `${remainingMinutes} ${remainingMinutes === 1 ? tr('taskReminderSettings.minuto') : tr('ui.minutos')}`
    )
  return parts.join(` ${tr('common.and')} `)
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
      setValidationError(tr('taskReminderSettings.informeUmNumeroInteiroMaior'))
      return
    }
    if (options.some((option) => option.minutes === minutes)) {
      setValidationError(tr('taskReminderSettings.esseIntervaloJaEstaNa'))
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
      <p className="setting-description">{tr('taskReminderSettings.aNotificacaoNoHorarioDo')}</p>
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
                  ? tr('taskReminderSettings.avisarAntes', { v: formatReminder(option.minutes) })
                  : tr('taskReminderSettings.personalizadoAntes', {
                      v: formatReminder(option.minutes)
                    })}
              </Switch>
              {!preset && (
                <Button
                  variant="ghost"
                  className="settings-icon-button"
                  type="button"
                  iconOnly
                  data-sound="delete"
                  aria-label={tr('taskReminderSettings.removerLembretePersonalizadoDe', {
                    v: formatReminder(option.minutes)
                  })}
                  title={tr('taskReminderSettings.removerLembrete')}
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
          {tr('taskReminderSettings.quantidadeDoLembretePersonalizadoPara')}{' '}
          {kind === 'start' ? tr('profileDiffView.inicio') : tr('profileDiffView.prazo')}
        </label>
        <Input
          id={`${inputId}-amount`}
          type="number"
          min="1"
          step="1"
          value={amount}
          aria-label={tr('taskReminderSettings.quantidadeEm', {
            v:
              kind === 'start'
                ? tr('taskReminderSettings.lembretesDeInicio')
                : tr('taskReminderSettings.lembretesDePrazo')
          })}
          onChange={(event) => {
            setAmount(event.target.value)
            setValidationError('')
          }}
        />
        <SelectPicker
          label={tr('taskReminderSettings.unidadeDoLembreteDe', {
            v: kind === 'start' ? tr('profileDiffView.inicio') : tr('profileDiffView.prazo')
          })}
          value={unit}
          options={[
            { value: 'minutes', label: tr('autoBackupSettings.minutos') },
            { value: 'hours', label: tr('autoBackupSettings.horas') }
          ]}
          onChange={(value) => setUnit(value as 'minutes' | 'hours')}
        />
        <Button type="submit" variant="secondary">
          <Plus size={14} />
          {tr('statusSettings.adicionar')}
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
    <ContentSection
      title={tr('taskReminderSettings.lembretesDeAtividades')}
      className="settings-content-section"
    >
      <p className="setting-description">
        {tr('taskReminderSettings.recebaNotificacoesSobreOInicio')}
      </p>
      <ReminderGroup
        title={tr('taskReminderSettings.inicioDaAtividade')}
        kind="start"
        options={reminders.start}
        onChange={(options) => update('start', options)}
      />
      <ReminderGroup
        title={tr('taskReminderSettings.vencimentoDaAtividade')}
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
          {tr('taskReminderSettings.restaurarPadrao')}
        </Button>
      </div>
    </ContentSection>
  )
}
