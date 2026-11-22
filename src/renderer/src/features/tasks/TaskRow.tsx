import { usePreferences, usePriorityLabel } from '../settings/preferencesContext'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Flag,
  Pencil,
  RotateCcw,
  Trash2,
  X
} from 'lucide-react'
import type { Task, TaskStatus, TaskStatusDefinition } from '../../../../shared/task'
import { useDismissDetailsOnOutsideClick } from './useDismissDetailsOnOutsideClick'
import { formatDateTime, formatEstimate, isDueToday } from './taskUtils'
import { TimeTrackerControl } from './TimeTrackerControl'
import { RecurringTaskMark } from './RecurringTaskMark'

export function TaskRow({
  task,
  currentTime,
  onUpdate,
  onDelete,
  onOpenDetails,
  statuses,
  trackerActive,
  trackerStartedAt,
  trackedSeconds,
  onTrackerToggle,
  trackerDisabled
}: {
  task: Task
  currentTime: number
  onUpdate: (operation: () => Promise<Task>) => Promise<boolean>
  onDelete: () => void
  onOpenDetails: () => void
  statuses: TaskStatusDefinition[]
  trackerActive: boolean
  trackerStartedAt: string | null
  trackedSeconds: number
  onTrackerToggle: (taskId: string, active: boolean) => void
  trackerDisabled: boolean
}): React.JSX.Element {
  const priorityLabel = usePriorityLabel()
  const { preferences } = usePreferences()
  const humanDateOptions = {
    enabled: preferences.humanDateLabels,
    range: preferences.humanDateRange
  }
  const statusDefinition = statuses.find((item) => item.name === task.status)
  const isCompleted = Boolean(statusDefinition?.isCompleted)
  const isClosed = Boolean(statusDefinition?.isCompleted || statusDefinition?.isCancelled)
  const dueTime = task.dueAt ? new Date(task.dueAt).getTime() : Number.NaN
  const dueToday = Boolean(task.dueAt && !isClosed && isDueToday(task.dueAt, currentTime))
  const isOverdue = Boolean(task.dueAt && !isClosed && dueTime < currentTime)

  function changeStatus(status: TaskStatus): void {
    void onUpdate(() => window.api.tasks.setStatus(task.id, status))
  }

  return (
    <article
      className={`task-row${isClosed ? ' task-row-closed' : ''}${isCompleted ? ' task-row-completed' : ''}${statusDefinition?.isCancelled ? ' task-row-cancelled' : ''}${isOverdue ? ' task-row-overdue' : ''}`}
    >
      <>
        <StatusPicker status={task.status} statuses={statuses} onChange={changeStatus} />
        <div className="task-row-copy">
          <span className="task-title"><span className="task-title-text">{task.title}</span>{task.recurrenceSeriesId && <RecurringTaskMark />}</span>
          <div className="task-row-subtitle">
            {task.startAt && (
              <span className="task-meta-item">
                Início {formatDateTime(task.startAt, humanDateOptions)}
              </span>
            )}
            {task.dueAt && (
              <span
                className={`task-meta-item task-deadline${isOverdue ? ' overdue' : ''}${dueToday ? ' due-today' : ''}`}
                aria-label={`${isOverdue ? 'Prazo vencido' : 'Prazo'}: ${formatDateTime(task.dueAt, humanDateOptions)}`}
              >
                {isOverdue && <AlertTriangle size={12} aria-hidden="true" />}
                {dueToday && <Flag size={12} aria-hidden="true" />}
                {isOverdue ? 'Vencida' : 'Prazo'}{' '}
                <time dateTime={task.dueAt}>{formatDateTime(task.dueAt, humanDateOptions)}</time>
              </span>
            )}
            {task.estimatedSeconds !== null && (
              <span className="task-meta-item">
                Estimativa {formatEstimate(task.estimatedSeconds)}
              </span>
            )}
            {task.priority && (
              <span className={`task-priority priority-${task.priority.toLowerCase()}`}>
                <Flag size={11} fill="currentColor" />
                {priorityLabel(task.priority)}
              </span>
            )}
            {task.subtaskProgress.total > 0 && (
              <span
                className="task-subtask-summary"
                aria-label={`${task.subtaskProgress.completed} de ${task.subtaskProgress.total} subtarefas concluídas`}
              >
                {task.subtaskProgress.completed}/{task.subtaskProgress.total} subtarefas
              </span>
            )}
          </div>
          {task.tags.length > 0 && (
            <div className="task-row-tags" aria-label="Tags da tarefa">
              {task.tags.map((tag) => (
                <span
                  className="task-tag-chip"
                  key={tag.id}
                  style={{ '--tag-color': tag.color } as React.CSSProperties}
                >
                  {tag.name}
                </span>
              ))}
            </div>
          )}
        </div>
        <div className="task-actions">
          {(!isClosed || trackerActive) && (
            <TimeTrackerControl
              taskId={task.id}
              taskTitle={task.title}
              active={trackerActive}
              startedAt={trackerStartedAt}
              totalSeconds={trackedSeconds}
              currentTime={currentTime}
              disabled={(isClosed && !trackerActive) || trackerDisabled}
              onToggle={onTrackerToggle}
              compact
            />
          )}
          {isClosed ? (
            <button
              className="task-icon-action"
              type="button"
              aria-label={`Reabrir ${task.title}`}
              title="Reabrir tarefa"
              onClick={() => void onUpdate(() => window.api.tasks.reopen(task.id))}
            >
              <RotateCcw size={15} />
            </button>
          ) : (
            <>
              <button
                className="task-icon-action complete-action"
                type="button"
                aria-label={`Concluir ${task.title}`}
                title="Concluir tarefa"
                onClick={() => void onUpdate(() => window.api.tasks.complete(task.id))}
              >
                <CheckCircle2 size={16} />
              </button>
              <button
                className="task-icon-action"
                type="button"
                aria-label={`Cancelar ${task.title}`}
                title="Cancelar tarefa"
                onClick={() => void onUpdate(() => window.api.tasks.cancel(task.id))}
              >
                <X size={16} />
              </button>
            </>
          )}
          <button
            className="task-icon-action"
            type="button"
            aria-label={`Editar ${task.title}`}
            title="Ver detalhes da tarefa"
            onClick={onOpenDetails}
          >
            <Pencil size={14} />
          </button>
          <button
            className="task-icon-action delete-action"
            type="button"
            aria-label={`Excluir ${task.title}`}
            title="Excluir permanentemente"
            onClick={onDelete}
          >
            <Trash2 size={14} />
          </button>
        </div>
      </>
    </article>
  )
}

export function StatusPicker({
  status,
  statuses,
  onChange,
  portal = false
}: {
  status: TaskStatus
  statuses: TaskStatusDefinition[]
  onChange: (status: TaskStatus) => void
  portal?: boolean
}): React.JSX.Element {
  return portal ? (
    <PortalStatusPicker status={status} statuses={statuses} onChange={onChange} />
  ) : (
    <InlineStatusPicker status={status} statuses={statuses} onChange={onChange} />
  )
}

function InlineStatusPicker({
  status,
  statuses,
  onChange
}: {
  status: TaskStatus
  statuses: TaskStatusDefinition[]
  onChange: (status: TaskStatus) => void
}): React.JSX.Element {
  const pickerRef = useRef<HTMLDetailsElement>(null)
  useDismissDetailsOnOutsideClick(pickerRef)
  const definition = statuses.find((item) => item.name === status)
  const colorStyle = { '--status-color': definition?.color ?? '#8d909b' } as React.CSSProperties

  return (
    <details ref={pickerRef} className="status-picker">
      <summary
        className={`status-dot-trigger${definition?.isCancelled ? ' status-cancelled' : ''}`}
        style={colorStyle}
        aria-label={`Status: ${status}`}
        title={`Status: ${status}`}
      >
        <i />
      </summary>
      <div className="status-menu" role="menu">
        {statuses.map((item) => (
          <button
            key={item.name}
            className={`status-menu-item${status === item.name ? ' selected' : ''}${item.isCancelled ? ' status-cancelled' : ''}`}
            type="button"
            role="menuitemradio"
            aria-checked={status === item.name}
            style={{ '--status-color': item.color } as React.CSSProperties}
            onClick={(event) => {
              onChange(item.name)
              event.currentTarget.closest('details')?.removeAttribute('open')
            }}
          >
            <i />
            <span>{item.name}</span>
            {status === item.name && <Check size={14} />}
          </button>
        ))}
      </div>
    </details>
  )
}

function PortalStatusPicker({
  status,
  statuses,
  onChange
}: {
  status: TaskStatus
  statuses: TaskStatusDefinition[]
  onChange: (status: TaskStatus) => void
}): React.JSX.Element {
  const pickerRef = useRef<HTMLDetailsElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [position, setPosition] = useState({ top: 0, left: 0 })
  const definition = statuses.find((item) => item.name === status)
  const colorStyle = { '--status-color': definition?.color ?? '#8d909b' } as React.CSSProperties

  useLayoutEffect(() => {
    if (!open) return
    const updatePosition = (): void => {
      const trigger = pickerRef.current?.querySelector('summary')
      const menu = menuRef.current
      if (!trigger || !menu) return
      const triggerRect = trigger.getBoundingClientRect()
      const menuRect = menu.getBoundingClientRect()
      const left = Math.max(8, Math.min(triggerRect.left, window.innerWidth - menuRect.width - 8))
      const below = triggerRect.bottom + 7
      const top =
        below + menuRect.height <= window.innerHeight - 8
          ? below
          : Math.max(8, triggerRect.top - menuRect.height - 7)
      setPosition({ top, left })
    }
    updatePosition()
    window.addEventListener('resize', updatePosition)
    window.addEventListener('scroll', updatePosition, true)
    return () => {
      window.removeEventListener('resize', updatePosition)
      window.removeEventListener('scroll', updatePosition, true)
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const dismiss = (event: PointerEvent): void => {
      const target = event.target
      if (
        !(target instanceof Node) ||
        pickerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      )
        return
      pickerRef.current?.removeAttribute('open')
      setOpen(false)
    }
    const dismissEscape = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      pickerRef.current?.removeAttribute('open')
      setOpen(false)
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('keydown', dismissEscape)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('keydown', dismissEscape)
    }
  }, [open])

  return (
    <details
      ref={pickerRef}
      className="status-picker gantt-status-picker"
      onToggle={() => setOpen(pickerRef.current?.open ?? false)}
    >
      <summary
        className={`status-dot-trigger${definition?.isCancelled ? ' status-cancelled' : ''}`}
        style={colorStyle}
        aria-label={`Status: ${status}`}
        title={`Status: ${status}`}
      >
        <i />
      </summary>
      {open &&
        createPortal(
          <div
            ref={menuRef}
            className="status-menu status-menu-portal"
            role="menu"
            style={{ top: position.top, left: position.left }}
          >
            {statuses.map((item) => (
              <button
                key={item.name}
                className={`status-menu-item${status === item.name ? ' selected' : ''}${item.isCancelled ? ' status-cancelled' : ''}`}
                type="button"
                role="menuitemradio"
                aria-checked={status === item.name}
                style={{ '--status-color': item.color } as React.CSSProperties}
                onClick={() => {
                  onChange(item.name)
                  pickerRef.current?.removeAttribute('open')
                  setOpen(false)
                }}
              >
                <i />
                <span>{item.name}</span>
                {status === item.name && <Check size={14} />}
              </button>
            ))}
          </div>,
          document.body
        )}
    </details>
  )
}
