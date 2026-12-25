import type { TaskGroup } from './organizeTasks'
import { usePreferences, usePriorityLabel } from '../settings/preferencesContext'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, Fragment } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight, Pencil, X, ChevronDown } from 'lucide-react'
import type { Task, TaskStatus, TaskStatusDefinition } from '../../../../shared/task'
import { Button, DateTimePicker, SelectPicker } from '../../components/ui'
import { playUiSound } from '../../components/uiSounds'
import { StatusPicker } from './StatusPicker'
import {
  formatDateTime,
  formatEstimate,
  getTaskDateQuickOptions,
  toIsoDateTime,
  toLocalDateTime
} from './taskUtils'
import { language, tr } from '../../../../shared/i18n'

type GanttScale = 'day' | 'week' | 'month'
type Tick = { start: Date; end: Date; label: string; detail: string; width: number }
const DAY_WIDTH = 42
const WEEK_WIDTH = 112
const MONTH_WIDTH = 128
const DAY_MS = 86_400_000
const SCROLL_EDGE_THRESHOLD = 120
const LABEL_WIDTH = 280

function tickCountFor(scale: GanttScale): number {
  return scale === 'day' ? 350 : 120
}

function initialOffsetFor(scale: GanttScale): number {
  const count = tickCountFor(scale)
  return scale === 'day' ? 7 - Math.floor(count / 2) : -Math.floor(count / 2)
}

function dayStart(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

function addDays(date: Date, amount: number): Date {
  const result = new Date(date)
  result.setDate(result.getDate() + amount)
  return result
}

function ticksFor(scale: GanttScale, offset: number, today: Date, count: number): Tick[] {
  const formatShort = (date: Date): string =>
    new Intl.DateTimeFormat(language(), { day: 'numeric', month: 'short' })
      .format(date)
      .replace('.', '')
  if (scale === 'day') {
    const first = addDays(dayStart(today), -7 + offset)
    return Array.from({ length: count }, (_, index) => {
      const start = addDays(first, index)
      return {
        start,
        end: addDays(start, 1),
        label: new Intl.DateTimeFormat(language(), { weekday: 'short' })
          .format(start)
          .replace('.', ''),
        detail: String(start.getDate()).padStart(2, '0'),
        width: DAY_WIDTH
      }
    })
  }
  if (scale === 'week') {
    const mondayOffset = (dayStart(today).getDay() + 6) % 7
    const first = addDays(dayStart(today), -mondayOffset + offset * 7)
    return Array.from({ length: count }, (_, index) => {
      const start = addDays(first, index * 7)
      const end = addDays(start, 7)
      return {
        start,
        end,
        label: `${formatShort(start)} – ${formatShort(addDays(end, -1))}`,
        detail: tr('ganttBoard.sem', { v: index + 1 }),
        width: WEEK_WIDTH
      }
    })
  }
  const firstMonth = new Date(today.getFullYear(), today.getMonth() + offset, 1)
  return Array.from({ length: count }, (_, index) => {
    const start = new Date(firstMonth.getFullYear(), firstMonth.getMonth() + index, 1)
    const end = new Date(firstMonth.getFullYear(), firstMonth.getMonth() + index + 1, 1)
    return {
      start,
      end,
      label: new Intl.DateTimeFormat(language(), { month: 'short' }).format(start).replace('.', ''),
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
  return new Intl.DateTimeFormat(language(), { day: '2-digit', month: 'short' })
    .format(date)
    .replace('.', '')
}

export function GanttBoard({
  tasks,
  statuses,
  onUpdateTask,
  onUpdateStatus,
  onOpenDetails,
  groups,
  collapsedGroups,
  onToggleGroup
}: {
  tasks: Task[]
  /** Com grupos, as linhas saem sob um cabeçalho recolhível por grupo. */
  groups?: TaskGroup[]
  collapsedGroups: Set<string>
  onToggleGroup: (id: string) => void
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
  const [offset, setOffset] = useState(() => initialOffsetFor('day'))
  const [tickCount, setTickCount] = useState(() => tickCountFor('day'))
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null)
  const [dateError, setDateError] = useState('')
  const [isDragging, setIsDragging] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)
  const pendingScrollAdjustment = useRef(0)
  const pendingCenterDate = useRef<Date | null>(dayStart(new Date()))
  const isRepositioning = useRef(false)
  const dragState = useRef<{
    pointerId: number
    startX: number
    lastX: number
    startScrollLeft: number
    scrollSoundDistance: number
  } | null>(null)
  const [today, setToday] = useState(() => dayStart(new Date()))
  const ticks = useMemo(
    () => ticksFor(scale, offset, today, tickCount),
    [scale, offset, today, tickCount]
  )
  const chartTasks = tasks
  const selectedTask = chartTasks.find((task) => task.id === selectedTaskId) ?? null
  const totalWidth = ticks.reduce((total, tick) => total + tick.width, 0)
  const todayStart = today
  const todayX = positionFor(todayStart, ticks)
  const rangeStart = ticks[0].start
  const rangeEnd = addDays(ticks[ticks.length - 1].end, -1)
  const rangeLabel = `${formatDate(rangeStart)} – ${formatDate(rangeEnd)}${rangeStart.getFullYear() !== rangeEnd.getFullYear() ? `, ${rangeEnd.getFullYear()}` : ` ${rangeEnd.getFullYear()}`}`
  const tickWidth = ticks[0].width

  useEffect(() => {
    const interval = window.setInterval(() => {
      setToday((current) => {
        const next = dayStart(new Date())
        return current.getTime() === next.getTime() ? current : next
      })
    }, 60_000)
    return () => window.clearInterval(interval)
  }, [])

  const setScrollLeft = useCallback((scrollLeft: number): void => {
    if (!scrollRef.current) return
    isRepositioning.current = true
    scrollRef.current.scrollLeft = scrollLeft
    window.requestAnimationFrame(() => {
      isRepositioning.current = false
    })
  }, [])

  const centerDateInViewport = useCallback(
    (date: Date, dateTicks: Tick[]): void => {
      const scrollElement = scrollRef.current
      if (!scrollElement) return
      const timelineViewportWidth = Math.max(0, scrollElement.clientWidth - LABEL_WIDTH)
      setScrollLeft(positionFor(date, dateTicks) - timelineViewportWidth / 2)
    },
    [setScrollLeft]
  )

  useLayoutEffect(() => {
    const scrollElement = scrollRef.current
    const centerDate = pendingCenterDate.current
    if (scrollElement && centerDate) {
      pendingCenterDate.current = null
      pendingScrollAdjustment.current = 0
      centerDateInViewport(centerDate, ticks)
      return
    }
    if (scrollElement && pendingScrollAdjustment.current) {
      scrollElement.scrollLeft += pendingScrollAdjustment.current
      pendingScrollAdjustment.current = 0
      isRepositioning.current = false
    }
  }, [centerDateInViewport, offset, scale, tickCount, ticks])

  function shiftTimeline(direction: -1 | 1, amount = 1): boolean {
    const scrollElement = scrollRef.current
    if (!scrollElement || isRepositioning.current) return false
    const maxScrollLeft = scrollElement.scrollWidth - scrollElement.clientWidth
    const shiftWidth = tickWidth * amount
    if (maxScrollLeft <= shiftWidth) return false
    isRepositioning.current = true
    pendingScrollAdjustment.current = direction < 0 ? shiftWidth : -shiftWidth
    setOffset((current) => current + direction * amount)
    return true
  }

  function handleTimelineScroll(event: React.UIEvent<HTMLDivElement>): void {
    if (isRepositioning.current) return
    const element = event.currentTarget
    const maxScrollLeft = element.scrollWidth - element.clientWidth
    if (maxScrollLeft <= tickWidth) return
    const edgeThreshold = Math.min(SCROLL_EDGE_THRESHOLD, Math.floor(tickWidth / 2) - 1)
    if (element.scrollLeft <= edgeThreshold) {
      shiftTimeline(-1)
    } else if (maxScrollLeft - element.scrollLeft <= edgeThreshold) {
      shiftTimeline(1)
    }
  }

  function handleTimelineWheel(event: React.WheelEvent<HTMLDivElement>): void {
    const element = event.currentTarget
    const deltaX = event.shiftKey ? event.deltaY : event.deltaX
    const maxScrollLeft = element.scrollWidth - element.clientWidth
    if (deltaX < 0 && element.scrollLeft <= 1) {
      if (shiftTimeline(-1)) event.preventDefault()
    } else if (deltaX > 0 && maxScrollLeft - element.scrollLeft <= 1) {
      if (shiftTimeline(1)) event.preventDefault()
    }
  }

  function handlePointerDown(event: React.PointerEvent<HTMLDivElement>): void {
    if (event.button !== 0) return
    if (
      event.target instanceof Element &&
      event.target.closest('button, input, select, textarea, a, [role="button"], [role="combobox"]')
    ) {
      return
    }
    dragState.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      lastX: event.clientX,
      startScrollLeft: event.currentTarget.scrollLeft,
      scrollSoundDistance: 0
    }
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    setIsDragging(true)
  }

  function handlePointerMove(event: React.PointerEvent<HTMLDivElement>): void {
    const drag = dragState.current
    if (!drag || drag.pointerId !== event.pointerId) return
    const nextScrollLeft = drag.startScrollLeft - (event.clientX - drag.startX)
    const previousScrollLeft = event.currentTarget.scrollLeft
    event.currentTarget.scrollLeft = nextScrollLeft
    if (event.currentTarget.scrollLeft !== previousScrollLeft) {
      drag.scrollSoundDistance += Math.abs(event.clientX - drag.lastX)
      while (drag.scrollSoundDistance >= tickWidth) {
        drag.scrollSoundDistance -= tickWidth
        playUiSound('scroll')
      }
    }
    drag.lastX = event.clientX
    event.preventDefault()
  }

  function endPointerDrag(event: React.PointerEvent<HTMLDivElement>): void {
    if (dragState.current?.pointerId !== event.pointerId) return
    dragState.current = null
    setIsDragging(false)
  }

  function resetTimeline(): void {
    pendingScrollAdjustment.current = 0
    const initialOffset = initialOffsetFor(scale)
    const initialTickCount = tickCountFor(scale)
    pendingCenterDate.current = todayStart
    setOffset(initialOffset)
    setTickCount(initialTickCount)
    if (offset === initialOffset && tickCount === initialTickCount) {
      pendingCenterDate.current = null
      centerDateInViewport(todayStart, ticks)
    }
  }

  function navigatePeriod(direction: -1 | 1): void {
    const scrollElement = scrollRef.current
    if (!scrollElement) return
    scrollElement.scrollBy({
      left: direction * Math.max(tickWidth, scrollElement.clientWidth * 0.8),
      behavior: 'smooth'
    })
  }

  function navigateTo(date: Date): void {
    const difference = Math.round((dayStart(date).getTime() - todayStart.getTime()) / DAY_MS)
    let nextOffset: number
    if (scale === 'day') nextOffset = difference - Math.floor(tickCount / 2) + 7
    else if (scale === 'week') {
      const mondayOffset = (todayStart.getDay() + 6) % 7
      nextOffset = Math.floor((difference + mondayOffset) / 7) - Math.floor(tickCount / 2)
    } else {
      const monthDifference =
        (date.getFullYear() - today.getFullYear()) * 12 + date.getMonth() - today.getMonth()
      nextOffset = monthDifference - Math.floor(tickCount / 2)
    }
    pendingCenterDate.current = dayStart(date)
    setOffset(nextOffset)
    if (offset === nextOffset) {
      pendingCenterDate.current = null
      centerDateInViewport(dayStart(date), ticks)
    }
  }

  function updateDate(task: Task, field: 'startAt' | 'dueAt', value: string): void {
    const normalized = toIsoDateTime(value)
    const startAt = field === 'startAt' ? normalized : task.startAt
    const dueAt = field === 'dueAt' ? normalized : task.dueAt
    if (startAt && dueAt && Date.parse(startAt) > Date.parse(dueAt)) {
      setDateError(tr('ganttBoard.aDataDeInicioDeve'))
      return
    }
    setDateError('')
    void onUpdateTask(task, { startAt, dueAt })
  }

  function renderTask(task: Task): React.JSX.Element {
    const hasPlannedDates = Boolean(task.startAt || task.dueAt)
    const start =
      dateOnly(task.startAt) ?? dateOnly(task.dueAt) ?? dateOnly(task.createdAt) ?? todayStart
    const end = dateOnly(task.dueAt) ?? start
    const dateDescription = hasPlannedDates
      ? `${task.startAt ? tr('ganttBoard.inicio', { v: formatDateTime(task.startAt, humanDateOptions) }) : ''} ${task.dueAt ? tr('ganttBoard.prazo', { v: formatDateTime(task.dueAt, humanDateOptions) }) : ''}`.trim()
      : tr('ganttBoard.semDatasPlanejadasCriadaEm', {
          v: formatDateTime(task.createdAt, humanDateOptions)
        })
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
              title={tr('ganttBoard.selecionarParaAjustarDatas')}
              onClick={() => {
                setSelectedTaskId(task.id)
                setDateError('')
              }}
            >
              {task.title}
            </button>

            <button
              className="gantt-task-open"
              type="button"
              aria-label={tr('ganttBoard.abrirDetalhesDe', { title: task.title })}
              title={tr('ganttBoard.abrirDetalhesDaTarefa')}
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
              title={`${task.title}: ${dateDescription}`}
              aria-label={tr('ganttBoard.periodoForaDaJanelaVisivel', {
                title: task.title,
                dateDescription
              })}
              onClick={() => navigateTo(outsideLeft ? start : end)}
            >
              {outsideLeft ? <ChevronLeft size={14} /> : <ChevronRight size={14} />}
            </button>
          ) : (
            <>
              <button
                className={`gantt-bar${status?.isCancelled ? ' cancelled' : ''}${!hasPlannedDates ? ' context-date' : ''}${partiallyLeft ? ' clipped-left' : ''}${partiallyRight ? ' clipped-right' : ''}`}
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
                title={`${task.title} · ${dateDescription}`}
                aria-label={tr('ganttBoard.statusSelecionarParaAjustarAs', {
                  title: task.title,
                  status: task.status,
                  dateDescription
                })}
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
                title={
                  hasPlannedDates
                    ? `${task.title}: ${formatDate(start)} – ${formatDate(end)}`
                    : tr('ganttBoard.criadaEm', { title: task.title, v: formatDate(start) })
                }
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
    <section className="gantt-view" aria-label={tr('ganttBoard.cronogramaGantt')}>
      <div className="gantt-toolbar">
        <div className="gantt-navigation">
          <Button
            variant="ghost"
            type="button"
            iconOnly
            aria-label={tr('ganttBoard.periodoAnterior')}
            title={tr('ganttBoard.periodoAnterior')}
            onClick={() => navigatePeriod(-1)}
          >
            <ChevronLeft size={16} />
          </Button>
          <Button
            variant="ghost"
            className="gantt-today-button"
            type="button"
            onClick={resetTimeline}
          >
            <CalendarDays size={14} />
            {tr('ganttBoard.hoje')}
          </Button>
          <Button
            variant="ghost"
            type="button"
            iconOnly
            aria-label={tr('ganttBoard.proximoPeriodo')}
            title={tr('ganttBoard.proximoPeriodo')}
            onClick={() => navigatePeriod(1)}
          >
            <ChevronRight size={16} />
          </Button>
          <span className="gantt-range-label">{rangeLabel}</span>
        </div>
        <SelectPicker
          label={tr('ganttBoard.escalaDoCronograma')}
          value={scale}
          options={[
            { value: 'day', label: tr('autoBackupSettings.dias') },
            { value: 'week', label: tr('ganttBoard.semanas') },
            { value: 'month', label: tr('ganttBoard.meses') }
          ]}
          onChange={(value) => {
            const nextScale = value as GanttScale
            pendingCenterDate.current = todayStart
            setScale(nextScale)
            pendingScrollAdjustment.current = 0
            setOffset(initialOffsetFor(nextScale))
            setTickCount(tickCountFor(nextScale))
          }}
        />
      </div>

      {selectedTask && (
        <div
          className="gantt-date-editor"
          aria-label={tr('ganttBoard.ajustarDatasDe', { title: selectedTask.title })}
        >
          <div className="gantt-date-editor-heading">
            <strong>{selectedTask.title}</strong>
            <span>{tr('ganttBoard.datasPlanejadas')}</span>
          </div>
          <label>
            <span>{tr('ganttBoard.inicio2')}</span>
            <DateTimePicker
              label={tr('ganttBoard.dataDeInicioDe', { title: selectedTask.title })}
              value={toLocalDateTime(selectedTask.startAt)}
              onChange={(value) => updateDate(selectedTask, 'startAt', value)}
              allowTextEntry
              quickDatesSide="right"
              quickDates={getTaskDateQuickOptions('start')}
            />
          </label>
          <label>
            <span>{tr('boardTypes.prazo')}</span>
            <DateTimePicker
              label={tr('ganttBoard.prazoDe', { title: selectedTask.title })}
              value={toLocalDateTime(selectedTask.dueAt)}
              onChange={(value) => updateDate(selectedTask, 'dueAt', value)}
              allowTextEntry
              quickDatesSide="left"
              quickDates={getTaskDateQuickOptions('due')}
            />
          </label>
          <Button
            data-sound="back"
            variant="ghost"
            className="gantt-date-editor-close"
            type="button"
            iconOnly
            aria-label={tr('ganttBoard.fecharPainelDeDatasPlanejadas')}
            title={tr('ganttBoard.fecharPainelDeDatasPlanejadas')}
            onClick={() => {
              setSelectedTaskId(null)
              setDateError('')
            }}
          >
            <X size={14} aria-hidden="true" />
          </Button>
        </div>
      )}
      {dateError && (
        <p className="gantt-date-error" role="alert">
          {dateError}
        </p>
      )}

      <div
        className={`gantt-scroll${isDragging ? ' is-dragging' : ''}`}
        ref={scrollRef}
        onScroll={handleTimelineScroll}
        onWheel={handleTimelineWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endPointerDrag}
        onPointerCancel={endPointerDrag}
        onLostPointerCapture={endPointerDrag}
        role="region"
        aria-label={tr('ganttBoard.cronogramaRoleHorizontalmenteParaNavegar')}
        tabIndex={0}
      >
        <div
          className="gantt-grid"
          style={
            {
              '--gantt-label-width': `${LABEL_WIDTH}px`,
              '--gantt-total-width': `${totalWidth}px`,
              '--gantt-tick-width': `${tickWidth}px`
            } as React.CSSProperties
          }
        >
          <div className="gantt-header-label">{tr('boardTypes.tarefa')}</div>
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
            groups ? (
              groups.map((group) => (
                <Fragment key={group.id}>
                  <h3 className="gantt-group-heading">
                    <button
                      type="button"
                      className="task-status-group-toggle"
                      aria-expanded={!collapsedGroups.has(group.id)}
                      onClick={() => onToggleGroup(group.id)}
                    >
                      {collapsedGroups.has(group.id) ? (
                        <ChevronRight size={14} aria-hidden="true" />
                      ) : (
                        <ChevronDown size={14} aria-hidden="true" />
                      )}
                      <span>{group.name}</span>
                      <span className="task-status-group-count">{group.tasks.length}</span>
                    </button>
                  </h3>
                  {!collapsedGroups.has(group.id) && group.tasks.map(renderTask)}
                </Fragment>
              ))
            ) : (
              chartTasks.map(renderTask)
            )
          ) : (
            <div className="gantt-empty" style={{ width: totalWidth }}>
              {tr('ganttBoard.nenhumaTarefaNosResultadosAtuais')}
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
