import { usePreferences, usePriorityLabel } from '../settings/preferencesContext'
import { useRef, useState } from 'react'
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Eye,
  Flag,
  RotateCcw,
  Trash2,
  X
} from 'lucide-react'
import type { Task, TaskStatus, TaskStatusDefinition } from '../../../../shared/task'
import { AdaptivePopover } from '../../components/ui'
import { formatDateTime, formatEstimate, isDueToday } from './taskUtils'
import { TimeTrackerControl } from './TimeTrackerControl'

export function TaskRow({
  task,
  entering,
  exiting,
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
  entering: boolean
  exiting: boolean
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
      className={`task-row${isClosed ? ' task-row-closed' : ''}${isCompleted ? ' task-row-completed' : ''}${statusDefinition?.isCancelled ? ' task-row-cancelled' : ''}${isOverdue ? ' task-row-overdue' : ''}${entering ? ' task-entering' : ''}${exiting ? ' task-exiting' : ''}`}
    >
      <>
        <StatusPicker status={task.status} statuses={statuses} onChange={changeStatus} />
        <div className="task-row-copy">
          <button
            className="task-title task-title-open"
            type="button"
            onClick={onOpenDetails}
            aria-label={`Visualizar ${task.title}`}
            title="Visualizar tarefa"
          >
            <span className="task-title-text">{task.title}</span>
            <Eye className="task-title-view-icon" size={13} aria-hidden="true" />
          </button>
          <div className="task-row-subtitle">
            {task.startAt && (
              <span className="task-meta-item">
                Início: {formatDateTime(task.startAt, humanDateOptions)}
              </span>
            )}
            {task.dueAt && (
              <span
                className={`task-meta-item task-deadline${isOverdue ? ' overdue' : ''}${dueToday ? ' due-today' : ''}`}
                aria-label={`${isOverdue ? 'Prazo vencido' : 'Prazo'}: ${formatDateTime(task.dueAt, humanDateOptions)}`}
              >
                {isOverdue && <AlertTriangle size={12} aria-hidden="true" />}
                {dueToday && <Flag size={12} aria-hidden="true" />}
                {isOverdue ? 'Vencida' : 'Prazo'}{':'}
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
                aria-label={`${task.subtaskProgress.completed} de ${task.subtaskProgress.total} subtarefas concluÃ­das`}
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
            aria-label={`Visualizar ${task.title}`}
            title="Visualizar tarefa"
            onClick={onOpenDetails}
          >
            <Eye size={14} />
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
  onChange
}: {
  status: TaskStatus
  statuses: TaskStatusDefinition[]
  onChange: (status: TaskStatus) => void
}): React.JSX.Element {
  return <InlineStatusPicker status={status} statuses={statuses} onChange={onChange} />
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
  const triggerRef = useRef<HTMLElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const definition = statuses.find((item) => item.name === status)
  const colorStyle = { '--status-color': definition?.color ?? '#8d909b' } as React.CSSProperties

  return (
    <details ref={pickerRef} className="status-picker" onToggle={() => setOpen(pickerRef.current?.open ?? false)}>
      <summary
        ref={triggerRef}
        className={`status-dot-trigger${definition?.isCancelled ? ' status-cancelled' : ''}`}
        style={colorStyle}
        aria-label={`Status: ${status}`}
        title={`Status: ${status}`}
      >
        <i />
      </summary>
      {open && <AdaptivePopover anchorRef={triggerRef} containerRef={menuRef} onDismiss={() => { setOpen(false); pickerRef.current?.removeAttribute('open') }}>
      <div className="status-menu" role="menu">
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
              setOpen(false)
              pickerRef.current?.removeAttribute('open')
            }}
          >
            <i />
            <span>{item.name}</span>
            {status === item.name && <Check size={14} />}
          </button>
        ))}
      </div>
      </AdaptivePopover>}
    </details>
  )
}
