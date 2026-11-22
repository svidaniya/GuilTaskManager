import { Checkbox, Input, SelectPicker } from '../../components/ui'

const dayOptions = [
  { value: '0', label: 'No mesmo dia' },
  { value: 'after', label: 'Após X dias' }
]

const timeOptions = [
  { value: 'fixed', label: 'Horário fixo' },
  { value: 'after', label: 'Horas e minutos após o uso' }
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
  const hours = Math.floor((elapsedMinutes ?? 0) / 60)
  const minutes = (elapsedMinutes ?? 0) % 60

  function setEnabled(checked: boolean): void {
    onChange(
      checked
        ? { scheduleMode: 'fixed', dayOffset: 0, fixedTime: '09:00', elapsedMinutes: null }
        : { scheduleMode: null, dayOffset: null, fixedTime: null, elapsedMinutes: null }
    )
  }

  function setDayOffset(dayOffset: number): void {
    onChange({
      scheduleMode: scheduleMode ?? 'fixed',
      dayOffset,
      fixedTime: scheduleMode === 'after' ? null : (fixedTime ?? '09:00'),
      elapsedMinutes: scheduleMode === 'after' ? (elapsedMinutes ?? 0) : null
    })
  }

  function setScheduleMode(value: string): void {
    const nextMode = value as 'fixed' | 'after'
    onChange({
      scheduleMode: nextMode,
      dayOffset: dayOffset ?? 0,
      fixedTime: nextMode === 'fixed' ? (fixedTime ?? '09:00') : null,
      elapsedMinutes: nextMode === 'after' ? (elapsedMinutes ?? 0) : null
    })
  }

  function setElapsedPart(part: 'hours' | 'minutes', value: number): void {
    const maximum = part === 'hours' ? 23 : 59
    const nextValue = Number.isFinite(value) ? Math.min(maximum, Math.max(0, Math.floor(value))) : 0
    const total = part === 'hours' ? nextValue * 60 + minutes : hours * 60 + nextValue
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
            <span>Dia</span>
            <SelectPicker
              label={`${title}: dia`}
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
              <span>Quantidade de dias</span>
              <Input
                type="number"
                min={1}
                max={36_500}
                step={1}
                value={dayOffset ?? 1}
                aria-label={`${title}: quantidade de dias`}
                onChange={(event) =>
                  setDayOffset(
                    Math.min(36_500, Math.max(1, event.currentTarget.valueAsNumber || 1))
                  )
                }
              />
            </label>
          )}
          <div className="form-field">
            <span>Horário</span>
            <SelectPicker
              label={`${title}: horário`}
              value={scheduleMode ?? 'fixed'}
              options={timeOptions}
              onChange={setScheduleMode}
            />
          </div>
          {scheduleMode === 'fixed' ? (
            <label className="form-field">
              <span>Definir horário</span>
              <Input
                type="time"
                value={fixedTime ?? '09:00'}
                aria-label={`${title}: horário fixo`}
                onChange={(event) =>
                  onChange({
                    scheduleMode: 'fixed',
                    dayOffset: dayOffset ?? 0,
                    fixedTime: event.currentTarget.value || '09:00',
                    elapsedMinutes: null
                  })
                }
              />
            </label>
          ) : (
            <div className="task-template-elapsed-time">
              <label className="form-field">
                <span>Horas após o uso</span>
                <Input
                  type="number"
                  min={0}
                  max={23}
                  step={1}
                  value={hours}
                  onChange={(event) => setElapsedPart('hours', event.currentTarget.valueAsNumber)}
                />
              </label>
              <label className="form-field">
                <span>Minutos após o uso</span>
                <Input
                  type="number"
                  min={0}
                  max={59}
                  step={1}
                  value={minutes}
                  onChange={(event) => setElapsedPart('minutes', event.currentTarget.valueAsNumber)}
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
        Escolha o mesmo dia ou quantos dias depois. O horário pode ser fixo ou somado ao momento de uso.
      </p>
      <div className="task-template-date-grid">
        <TemplateDateField
          title="Início"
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
          title="Vencimento"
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
