import { TaskOrigin } from './TaskOrigin'
import { BoardButton } from '../board/BoardButton'
import { TaskOriginContext } from './originContext'
import { useContext } from 'react'
import { data as apiData } from '../../api/data'
import { usePreferences, usePriorityLabel } from '../settings/preferencesContext'
import { PostponeIcon } from './PostponeIcon'
import { CheckCircle2, Flag, RotateCcw, Trash2 } from 'lucide-react'
import type { Task, TaskStatus, TaskStatusDefinition } from '../../../../shared/task'
import { StatusPicker } from './StatusPicker'
import { formatDateTime, formatEstimate } from './taskUtils'
import { TimeTrackerControl } from './TimeTrackerControl'
import { tr } from '../../../../shared/i18n'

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
  const isOverdue = Boolean(task.dueAt && !isClosed && dueTime < currentTime)
  const hasOrigin = useContext(TaskOriginContext).has(task.workspaceId)
  const hasMetadata = Boolean(
    hasOrigin ||
    task.startAt ||
    task.dueAt ||
    task.estimatedSeconds !== null ||
    task.subtaskProgress.total > 0
  )

  // Mantém o horário do prazo e leva a data para amanhã.
  function postpone(): void {
    const due = new Date(task.dueAt as string)
    const next = new Date(currentTime)
    next.setDate(next.getDate() + 1)
    next.setHours(due.getHours(), due.getMinutes(), 0, 0)
    void onUpdate(() =>
      apiData.tasks.update(task.id, { title: task.title, dueAt: next.toISOString() })
    )
  }

  function changeStatus(status: TaskStatus): void {
    void onUpdate(() => apiData.tasks.setStatus(task.id, status))
  }

  return (
    <article
      className={`task-row${isOverdue ? ' is-overdue' : ''}${isClosed ? ' task-row-closed' : ''}${isCompleted ? ' task-row-completed' : ''}${statusDefinition?.isCancelled ? ' task-row-cancelled' : ''}${isOverdue ? ' task-row-overdue' : ''}${entering ? ' task-entering' : ''}${exiting ? ' task-exiting' : ''}`}
    >
      <>
        <StatusPicker status={task.status} statuses={statuses} onChange={changeStatus} />
        <div className={`task-row-copy${hasMetadata ? '' : ' task-row-copy-single'}`}>
          <div className="task-row-heading">
            <button
              className="task-title task-title-open"
              type="button"
              onClick={onOpenDetails}
              aria-label={tr('taskRow.visualizar', { title: task.title })}
              title={tr('taskDetailsDialog.visualizarTarefa')}
            >
              <span className="task-title-text">{task.title}</span>
            </button>
            {task.tags.length > 0 && (
              <div className="task-row-tags" aria-label={tr('taskRow.tagsDaTarefa')}>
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
          <div className="task-row-subtitle">
            <TaskOrigin task={task} />
            {task.startAt && (
              <span className="task-meta-item">
                {tr('taskRow.inicio', { v: formatDateTime(task.startAt, humanDateOptions) })}
              </span>
            )}
            {task.dueAt && (
              <span
                className={`task-meta-item task-deadline${isOverdue ? ' overdue' : ''}`}
                aria-label={`${isOverdue ? tr('kanbanBoard.prazoVencido') : tr('boardTypes.prazo')}: ${formatDateTime(task.dueAt, humanDateOptions)}`}
              >
                {isOverdue ? tr('taskDetailsDialog.vencida') : tr('boardTypes.prazo')}
                {':'}
                <time dateTime={task.dueAt}>{formatDateTime(task.dueAt, humanDateOptions)}</time>
              </span>
            )}
            {task.estimatedSeconds !== null && (
              <span className="task-meta-item">
                {tr('kanbanBoard.estimativa', { v: formatEstimate(task.estimatedSeconds) })}
              </span>
            )}
            {task.subtaskProgress.total > 0 && (
              <span
                className="task-subtask-summary"
                aria-label={tr('kanbanBoard.deSubtarefasConcluidas', {
                  completed: task.subtaskProgress.completed,
                  total: task.subtaskProgress.total
                })}
              >
                {tr('taskRow.subtarefas', {
                  completed: task.subtaskProgress.completed,
                  total: task.subtaskProgress.total
                })}
              </span>
            )}
          </div>
        </div>
        <div className="task-actions">
          {isOverdue && (
            <button
              className="task-icon-action postpone-action"
              type="button"
              aria-label={tr('taskRow.adiarParaAmanha', { title: task.title })}
              title={tr('taskRow.adiarParaAmanha2')}
              onClick={postpone}
            >
              <PostponeIcon size={15} />
            </button>
          )}
          {task.priority && (
            <span
              className={`task-priority-flag priority-${task.priority.toLowerCase()}`}
              role="img"
              aria-label={tr('taskRow.prioridade', { v: priorityLabel(task.priority) })}
              title={tr('taskRow.prioridade', { v: priorityLabel(task.priority) })}
              tabIndex={0}
            >
              <Flag size={14} fill="currentColor" aria-hidden="true" />
            </span>
          )}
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
              role={isCompleted ? 'checkbox' : undefined}
              aria-checked={isCompleted ? true : undefined}
              aria-label={tr('taskRow.reabrir', { title: task.title })}
              title={tr('taskBlock.reabrirTarefa')}
              onClick={() => void onUpdate(() => apiData.tasks.reopen(task.id))}
            >
              <RotateCcw size={15} />
            </button>
          ) : (
            <>
              <button
                className="task-icon-action complete-action"
                type="button"
                role="checkbox"
                aria-checked={false}
                aria-label={tr('taskRow.concluir', { title: task.title })}
                title={tr('taskBlock.concluirTarefa')}
                onClick={() => void onUpdate(() => apiData.tasks.complete(task.id))}
              >
                <CheckCircle2 size={16} />
              </button>
            </>
          )}
          <BoardButton task={task} />
          <button
            className="task-icon-action delete-action"
            type="button"
            aria-label={tr('taskDetailsDialog.excluir', { title: task.title })}
            title={tr('taskRow.excluirPermanentemente')}
            onClick={onDelete}
          >
            <Trash2 size={14} />
          </button>
        </div>
      </>
    </article>
  )
}
