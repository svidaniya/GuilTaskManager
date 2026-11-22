import { usePreferences, usePriorityLabel } from '../settings/preferencesContext'
import { useState } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight, Pencil } from 'lucide-react'
import type { Task, TaskStatus, TaskStatusDefinition } from '../../../../shared/task'
import { Button, DateTimePicker, SelectPicker } from '../../components/ui'
import { StatusPicker } from './TaskRow'
import { formatDateTime, formatEstimate, toIsoDateTime, toLocalDateTime } from './taskUtils'
import { RecurringTaskMark } from './RecurringTaskMark'

type GanttScale = 'day' | 'week' | 'month'
type Tick = { start: Date; end: Date; label: string; detail: string; width: number }
const DAY_WIDTH = 42
const WEEK_WIDTH = 112
const MONTH_WIDTH = 128
const DAY_MS = 86_400_000

function dayStart(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

function addDays(date: Date, amount: number): Date {
  const result = new Date(date)
  result.setDate(result.getDate() + amount)
  return result
}

function ticksFor(scale: GanttScale, offset: number, today: Date): Tick[] {
  const formatShort = (date: Date): string =>
    new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short' })
      .format(date)
      .replace('.', '')
  if (scale === 'day') {
    const first = addDays(dayStart(today), -7 + offset * 28)
    return Array.from({ length: 35 }, (_, index) => {
      const start = addDays(first, index)
      return {
        start,
        end: addDays(start, 1),
        label: new Intl.DateTimeFormat('pt-BR', { weekday: 'short' })
          .format(start)
          .replace('.', ''),
        detail: String(start.getDate()).padStart(2, '0'),
        width: DAY_WIDTH
      }
    })
  }
  if (scale === 'week') {
    const mondayOffset = (dayStart(today).getDay() + 6) % 7
    const first = addDays(dayStart(today), -mondayOffset + offset * 84)
    return Array.from({ length: 12 }, (_, index) => {
      const start = addDays(first, index * 7)
      const end = addDays(start, 7)
      return {
        start,
        end,
        label: `${formatShort(start)} – ${formatShort(addDays(end, -1))}`,
        detail: `Sem. ${index + 1}`,
        width: WEEK_WIDTH
      }
    })
  }
  const firstMonth = new Date(today.getFullYear(), today.getMonth() + offset * 12, 1)
  return Array.from({ length: 12 }, (_, index) => {
    const start = new Date(firstMonth.getFullYear(), firstMonth.getMonth() + index, 1)
    const end = new Date(firstMonth.getFullYear(), firstMonth.getMonth() + index + 1, 1)
    return {
      start,
      end,
      label: new Intl.DateTimeFormat('pt-BR', { month: 'short' }).format(start).replace('.', ''),
      detail: String(start.getFullYear()),
      width: MONTH_WIDTH
    }
  })
}

function positionFor(date: Date, ticks: Tick[]): number {
  let position = 0
  const timestamp = date.getTime()
  for (const tick of ticks) {
    const start = tick.start.getTime()
    const end = tick.end.getTime()
    if (timestamp <= start) return position
    if (timestamp < end) return position + ((timestamp - start) / (end - start)) * tick.width
    position += tick.width
  }
  return position
}

function dateOnly(value: string | null): Date | null {
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : dayStart(date)
}

function formatDate(date: Date): string {
  return new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short' })
    .format(date)
    .replace('.', '')
}

export function GanttBoard({
  tasks,
  statuses,
  onUpdateTask,
  onUpdateStatus,
  onOpenDetails
}: {
  tasks: Task[]
  statuses: TaskStatusDefinition[]
  onUpdateTask: (
    task: Task,
    dates: { startAt: string | null; dueAt: string | null }
  ) => Promise<boolean>
  onUpdateStatus: (task: Task, status: TaskStatus) => Promise<boolean>
  onOpenDetails: (task: Task) => void
}): React.JSX.Element {
  const priorityLabel = usePriorityLabel()
  const { preferences } = usePreferences()
  const humanDateOptions = {
    enabled: preferences.humanDateLabels,
    range: preferences.humanDateRange
  }
  const [scale, setScale] = useState<GanttScale>('day')
  const [offset, setOffset] = useState(0)
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null)
  const [dateError, setDateError] = useState('')
  const today = new Date()
  const ticks = ticksFor(scale, offset, today)
  const chartTasks = tasks.filter((task) => task.startAt || task.dueAt)
  const selectedTask = chartTasks.find((task) => task.id === selectedTaskId) ?? null
  const totalWidth = ticks.reduce((total, tick) => total + tick.width, 0)
  const todayStart = dayStart(today)
  const todayX = positionFor(todayStart, ticks)
  const rangeStart = ticks[0].start
  const rangeEnd = addDays(ticks[ticks.length - 1].end, -1)
  const rangeLabel = `${formatDate(rangeStart)} – ${formatDate(rangeEnd)}${rangeStart.getFullYear() !== rangeEnd.getFullYear() ? `, ${rangeEnd.getFullYear()}` : ` ${rangeEnd.getFullYear()}`}`
  const tickWidth = ticks[0].width

  function navigateTo(date: Date): void {
    const difference = Math.round((dayStart(date).getTime() - todayStart.getTime()) / DAY_MS)
    if (scale === 'day') setOffset(Math.floor((difference + 7) / 28))
    else if (scale === 'week') setOffset(Math.floor(difference / 84))
    else {
      const monthDifference =
        (date.getFullYear() - today.getFullYear()) * 12 + date.getMonth() - today.getMonth()
      setOffset(Math.floor(monthDifference / 12))
    }
  }

  function updateDate(task: Task, field: 'startAt' | 'dueAt', value: string): void {
    const normalized = toIsoDateTime(value)
    const startAt = field === 'startAt' ? normalized : task.startAt
    const dueAt = field === 'dueAt' ? normalized : task.dueAt
    if (startAt && dueAt && Date.parse(startAt) > Date.parse(dueAt)) {
      setDateError('A data de início deve ser anterior ao prazo.')
      return
    }
    setDateError('')
    void onUpdateTask(task, { startAt, dueAt })
  }

  function renderTask(task: Task): React.JSX.Element {
    const start = dateOnly(task.startAt) ?? dateOnly(task.dueAt)!
    const end = dateOnly(task.dueAt) ?? start
    const startPosition = positionFor(start, ticks)
    const endPosition = positionFor(addDays(end, 1), ticks)
    const left = Math.max(0, Math.min(totalWidth, startPosition))
    const right = Math.max(left + 8, Math.min(totalWidth, endPosition))
    const outsideLeft = endPosition <= 0
    const outsideRight = startPosition >= totalWidth
    const partiallyLeft = startPosition < 0 && !outsideLeft
    const partiallyRight = endPosition > totalWidth && !outsideRight
    const status = statuses.find((item) => item.name === task.status)
    const selected = selectedTaskId === task.id
    const todayVisible = todayStart >= ticks[0].start && todayStart < ticks[ticks.length - 1].end
    const labelLeft = outsideLeft ? 18 : outsideRight ? Math.max(4, totalWidth - 22) : right + 8
    const clippedWidth = Math.max(0, totalWidth - labelLeft)

    return (
      <div
        className={`gantt-row${selected ? ' selected' : ''}${status?.isCancelled ? ' is-cancelled' : ''}`}
        key={task.id}
      >
        <div className="gantt-task-label">
          <div className="gantt-task-title-line">
            <button
              className="gantt-task-select"
              type="button"
              aria-pressed={selected}
              title="Selecionar para ajustar datas"
              onClick={() => {
                setSelectedTaskId(task.id)
                setDateError('')
              }}
            >
              {task.title}
            </button>
            {task.recurrenceSeriesId && <RecurringTaskMark />}
            <button
              className="gantt-task-open"
              type="button"
              aria-label={`Abrir detalhes de ${task.title}`}
              title="Abrir detalhes da tarefa"
              onClick={() => onOpenDetails(task)}
            >
              <Pencil size={12} aria-hidden="true" />
            </button>
          </div>
          <div className="gantt-task-meta">
            <StatusPicker
              status={task.status}
              statuses={statuses}
              onChange={(nextStatus) => void onUpdateStatus(task, nextStatus)}
              portal
            />
            <span className={status?.isCancelled ? 'gantt-cancelled-label' : ''}>
              {task.status}
            </span>
            {task.priority && (
              <span className={`gantt-priority priority-${task.priority.toLowerCase()}`}>
                {priorityLabel(task.priority)}
              </span>
            )}
            {task.estimatedSeconds !== null && (
              <span className="gantt-estimate">Est. {formatEstimate(task.estimatedSeconds)}</span>
            )}
          </div>
        </div>
        <div
          className="gantt-track"
          style={{ width: totalWidth, '--today-x': `${todayX}px` } as React.CSSProperties}
        >
          {ticks.map((tick, index) => {
            const weekend =
              scale === 'day' && (tick.start.getDay() === 0 || tick.start.getDay() === 6)
            return (
              <span
                className={`gantt-track-cell${weekend ? ' weekend' : ''}${todayVisible && todayStart >= tick.start && todayStart < tick.end ? ' today' : ''}`}
                key={`${tick.start.toISOString()}-${index}`}
                style={{ width: tick.width }}
                aria-hidden="true"
              />
            )
          })}
          {todayVisible && <span className="gantt-today-line" aria-hidden="true" />}
          {outsideLeft || outsideRight ? (
            <button
              className={`gantt-offscreen-marker ${outsideLeft ? 'left' : 'right'}`}
              type="button"
              title={`${task.title}: ${task.startAt ? `Início ${formatDateTime(task.startAt, humanDateOptions)}` : ''} ${task.dueAt ? `Prazo ${formatDateTime(task.dueAt, humanDateOptions)}` : ''}`}
              aria-label={`${task.title}, período fora da janela visível. Navegar até o período da tarefa.`}
              onClick={() => navigateTo(outsideLeft ? start : end)}
            >
              {outsideLeft ? <ChevronLeft size={14} /> : <ChevronRight size={14} />}
            </button>
          ) : (
            <>
              <button
                className={`gantt-bar${status?.isCancelled ? ' cancelled' : ''}${partiallyLeft ? ' clipped-left' : ''}${partiallyRight ? ' clipped-right' : ''}`}
                style={
                  {
                    left,
                    width: Math.max(10, right - left),
                    '--bar-color': status?.isCancelled
                      ? 'var(--muted)'
                      : (status?.color ?? 'var(--primary)')
                  } as React.CSSProperties
                }
                type="button"
                title={`${task.title} · ${task.startAt ? `Início ${formatDateTime(task.startAt, humanDateOptions)}` : ''} ${task.dueAt ? `Prazo ${formatDateTime(task.dueAt, humanDateOptions)}` : ''}`}
                aria-label={`${task.title}; status ${task.status}; ${task.startAt ? `início ${formatDateTime(task.startAt, humanDateOptions)}` : ''} ${task.dueAt ? `prazo ${formatDateTime(task.dueAt, humanDateOptions)}` : ''}. Selecionar para ajustar as datas.`}
                aria-pressed={selected}
                onClick={() => {
                  setSelectedTaskId(task.id)
                  setDateError('')
                }}
              />
              <button
                className="gantt-bar-title"
                type="button"
                style={{ left: labelLeft, maxWidth: clippedWidth }}
                title={`${task.title}: ${formatDate(start)} – ${formatDate(end)}`}
                onClick={() => onOpenDetails(task)}
              >
                {task.title}
              </button>
            </>
          )}
        </div>
      </div>
    )
  }

  return (
    <section className="gantt-view" aria-label="Cronograma Gantt">
      <div className="gantt-toolbar">
        <div className="gantt-navigation">
          <Button
            variant="ghost"
            type="button"
            aria-label="Período anterior"
            title="Período anterior"
            onClick={() => setOffset((current) => current - 1)}
          >
            <ChevronLeft size={16} />
          </Button>
          <Button
            variant="ghost"
            className="gantt-today-button"
            type="button"
            onClick={() => setOffset(0)}
          >
            <CalendarDays size={14} />
            Hoje
          </Button>
          <Button
            variant="ghost"
            type="button"
            aria-label="Próximo período"
            title="Próximo período"
            onClick={() => setOffset((current) => current + 1)}
          >
            <ChevronRight size={16} />
          </Button>
          <span className="gantt-range-label">{rangeLabel}</span>
        </div>
        <SelectPicker
          label="Escala do cronograma"
          value={scale}
          options={[
            { value: 'day', label: 'Dias' },
            { value: 'week', label: 'Semanas' },
            { value: 'month', label: 'Meses' }
          ]}
          onChange={(value) => {
            setScale(value as GanttScale)
            setOffset(0)
          }}
        />
      </div>

      {selectedTask && (
        <div className="gantt-date-editor" aria-label={`Ajustar datas de ${selectedTask.title}`}>
          <div className="gantt-date-editor-heading">
            <strong>{selectedTask.title}</strong>
            <span>Datas planejadas</span>
          </div>
          <label>
            <span>Início</span>
            <DateTimePicker
              label={`Data de início de ${selectedTask.title}`}
              value={toLocalDateTime(selectedTask.startAt)}
              onChange={(value) => updateDate(selectedTask, 'startAt', value)}
            />
          </label>
          <label>
            <span>Prazo</span>
            <DateTimePicker
              label={`Prazo de ${selectedTask.title}`}
              value={toLocalDateTime(selectedTask.dueAt)}
              onChange={(value) => updateDate(selectedTask, 'dueAt', value)}
            />
          </label>
        </div>
      )}
      {dateError && (
        <p className="gantt-date-error" role="alert">
          {dateError}
        </p>
      )}

      <div
        className="gantt-scroll"
        role="region"
        aria-label="Cronograma; role horizontalmente para navegar"
        tabIndex={0}
      >
        <div
          className="gantt-grid"
          style={
            {
              '--gantt-label-width': '280px',
              '--gantt-total-width': `${totalWidth}px`,
              '--gantt-tick-width': `${tickWidth}px`
            } as React.CSSProperties
          }
        >
          <div className="gantt-header-label">Tarefa</div>
          <div className="gantt-timeline-header" style={{ width: totalWidth }}>
            {ticks.map((tick, index) => {
              const todayTick = todayStart >= tick.start && todayStart < tick.end
              const weekend =
                scale === 'day' && (tick.start.getDay() === 0 || tick.start.getDay() === 6)
              return (
                <div
                  className={`gantt-tick${todayTick ? ' is-today' : ''}${weekend ? ' weekend' : ''}`}
                  key={`${tick.start.toISOString()}-${index}`}
                  style={{ width: tick.width }}
                >
                  <span>{tick.label}</span>
                  <strong>{tick.detail}</strong>
                </div>
              )
            })}
          </div>
          {chartTasks.length ? (
            chartTasks.map(renderTask)
          ) : (
            <div className="gantt-empty" style={{ width: totalWidth }}>
              Nenhuma tarefa com data de início ou prazo nos resultados atuais.
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
