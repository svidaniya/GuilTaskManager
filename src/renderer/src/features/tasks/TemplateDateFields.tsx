import {
  DEFAULT_SCHEDULE_TIME,
  MAX_SCHEDULE_DAY_OFFSET,
  HOURS_PER_DAY,
  MINUTES_PER_HOUR
} from '../../../../shared/config'
import { Checkbox, NumberInput, SelectPicker, TimePicker } from '../../components/ui'
import { tr } from '../../../../shared/i18n'

const dayOptions = [
  { value: '0', label: tr('templateDateFields.noMesmoDia') },
  { value: 'after', label: tr('templateDateFields.aposXDias') }
]

const timeOptions = [
  { value: 'fixed', label: tr('templateDateFields.horarioFixo') },
  { value: 'after', label: tr('templateDateFields.horasEMinutosAposA') }
]

function TemplateDateField({
  title,
  scheduleMode,
  dayOffset,
  fixedTime,
  elapsedMinutes,
  onChange
}: {
  title: string
  scheduleMode: 'fixed' | 'after' | null
  dayOffset: number | null
  fixedTime: string | null
  elapsedMinutes: number | null
  onChange: (value: {
    scheduleMode: 'fixed' | 'after' | null
    dayOffset: number | null
    fixedTime: string | null
    elapsedMinutes: number | null
  }) => void
}): React.JSX.Element {
  const enabled = scheduleMode !== null
  const dayValue = (dayOffset ?? 0) === 0 ? '0' : 'after'
  const hours = Math.floor((elapsedMinutes ?? 0) / MINUTES_PER_HOUR)
  const minutes = (elapsedMinutes ?? 0) % MINUTES_PER_HOUR

  function setEnabled(checked: boolean): void {
    onChange(
      checked
        ? {
            scheduleMode: 'fixed',
            dayOffset: 0,
            fixedTime: DEFAULT_SCHEDULE_TIME,
            elapsedMinutes: null
          }
        : { scheduleMode: null, dayOffset: null, fixedTime: null, elapsedMinutes: null }
    )
  }

  function setDayOffset(dayOffset: number): void {
    onChange({
      scheduleMode: scheduleMode ?? 'fixed',
      dayOffset,
      fixedTime: scheduleMode === 'after' ? null : (fixedTime ?? DEFAULT_SCHEDULE_TIME),
      elapsedMinutes: scheduleMode === 'after' ? (elapsedMinutes ?? 0) : null
    })
  }

  function setScheduleMode(value: string): void {
    const nextMode = value as 'fixed' | 'after'
    onChange({
      scheduleMode: nextMode,
      dayOffset: dayOffset ?? 0,
      fixedTime: nextMode === 'fixed' ? (fixedTime ?? DEFAULT_SCHEDULE_TIME) : null,
      elapsedMinutes: nextMode === 'after' ? (elapsedMinutes ?? 0) : null
    })
  }

  function setElapsedPart(part: 'hours' | 'minutes', value: number): void {
    const maximum = part === 'hours' ? HOURS_PER_DAY - 1 : MINUTES_PER_HOUR - 1
    const nextValue = Number.isFinite(value) ? Math.min(maximum, Math.max(0, Math.floor(value))) : 0
    const total =
      part === 'hours'
        ? nextValue * MINUTES_PER_HOUR + minutes
        : hours * MINUTES_PER_HOUR + nextValue
    onChange({
      scheduleMode: 'after',
      dayOffset: dayOffset ?? 0,
      fixedTime: null,
      elapsedMinutes: total
    })
  }

  return (
    <div className="form-field task-template-offset-field">
      <Checkbox checked={enabled} onChange={setEnabled}>
        {title}
      </Checkbox>
      {enabled && (
        <div className="task-template-schedule-controls">
          <div className="form-field">
            <span>{tr('templateDateFields.dia')}</span>
            <SelectPicker
              label={tr('templateDateFields.dia2', { title })}
              value={dayValue}
              options={dayOptions}
              onChange={(value) => {
                if (value === '0') setDayOffset(0)
                else setDayOffset(dayOffset && dayOffset > 0 ? dayOffset : 1)
              }}
            />
          </div>
          {dayValue === 'after' && (
            <label className="form-field">
              <span>{tr('templateDateFields.quantidadeDeDias')}</span>
              <NumberInput
                value={dayOffset ?? 1}
                min={1}
                max={MAX_SCHEDULE_DAY_OFFSET}
                label={tr('templateDateFields.quantidadeDeDias2', { title })}
                onChange={setDayOffset}
              />
            </label>
          )}
          <div className="form-field">
            <span>{tr('ui.horario')}</span>
            <SelectPicker
              label={tr('templateDateFields.horario', { title })}
              value={scheduleMode ?? 'fixed'}
              options={timeOptions}
              onChange={setScheduleMode}
            />
          </div>
          {scheduleMode === 'fixed' ? (
            <label className="form-field">
              <span>{tr('templateDateFields.definirHorario')}</span>
              <TimePicker
                value={fixedTime ?? DEFAULT_SCHEDULE_TIME}
                label={tr('templateDateFields.horarioFixo2', { title })}
                onChange={(fixedTime) =>
                  onChange({
                    scheduleMode: 'fixed',
                    dayOffset: dayOffset ?? 0,
                    fixedTime,
                    elapsedMinutes: null
                  })
                }
              />
            </label>
          ) : (
            <div className="task-template-elapsed-time">
              <label className="form-field">
                <span>{tr('templateDateFields.horasAposAOcorrencia')}</span>
                <NumberInput
                  value={hours}
                  min={0}
                  max={HOURS_PER_DAY - 1}
                  label={tr('templateDateFields.horasAposAOcorrencia')}
                  onChange={(value) => setElapsedPart('hours', value)}
                />
              </label>
              <label className="form-field">
                <span>{tr('templateDateFields.minutosAposAOcorrencia')}</span>
                <NumberInput
                  value={minutes}
                  min={0}
                  max={MINUTES_PER_HOUR - 1}
                  label={tr('templateDateFields.minutosAposAOcorrencia')}
                  onChange={(value) => setElapsedPart('minutes', value)}
                />
              </label>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export function TemplateDateFields({
  startScheduleMode,
  startDayOffset,
  startFixedTime,
  startElapsedMinutes,
  dueScheduleMode,
  dueDayOffset,
  dueFixedTime,
  dueElapsedMinutes,
  onStartChange,
  onDueChange
}: {
  startScheduleMode: 'fixed' | 'after' | null
  startDayOffset: number | null
  startFixedTime: string | null
  startElapsedMinutes: number | null
  dueScheduleMode: 'fixed' | 'after' | null
  dueDayOffset: number | null
  dueFixedTime: string | null
  dueElapsedMinutes: number | null
  onStartChange: (value: {
    startScheduleMode: 'fixed' | 'after' | null
    startDayOffset: number | null
    startFixedTime: string | null
    startElapsedMinutes: number | null
  }) => void
  onDueChange: (value: {
    dueScheduleMode: 'fixed' | 'after' | null
    dueDayOffset: number | null
    dueFixedTime: string | null
    dueElapsedMinutes: number | null
  }) => void
}): React.JSX.Element {
  return (
    <>
      <p className="setting-description task-template-date-note">
        {tr('templateDateFields.escolhaOMesmoDiaOu')}
      </p>
      <div className="task-template-date-grid">
        <TemplateDateField
          title={tr('ganttBoard.inicio2')}
          scheduleMode={startScheduleMode}
          dayOffset={startDayOffset}
          fixedTime={startFixedTime}
          elapsedMinutes={startElapsedMinutes}
          onChange={(value) =>
            onStartChange({
              startScheduleMode: value.scheduleMode,
              startDayOffset: value.dayOffset,
              startFixedTime: value.fixedTime,
              startElapsedMinutes: value.elapsedMinutes
            })
          }
        />
        <TemplateDateField
          title={tr('templateDateFields.vencimento')}
          scheduleMode={dueScheduleMode}
          dayOffset={dueDayOffset}
          fixedTime={dueFixedTime}
          elapsedMinutes={dueElapsedMinutes}
          onChange={(value) =>
            onDueChange({
              dueScheduleMode: value.scheduleMode,
              dueDayOffset: value.dayOffset,
              dueFixedTime: value.fixedTime,
              dueElapsedMinutes: value.elapsedMinutes
            })
          }
        />
      </div>
    </>
  )
}
