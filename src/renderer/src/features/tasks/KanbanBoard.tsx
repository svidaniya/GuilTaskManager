import { TaskOrigin } from './TaskOrigin'
import type { TaskGroup } from './organizeTasks'
import { usePreferences, usePriorityLabel } from '../settings/preferencesContext'
import { Fragment, useMemo, useState } from 'react'
import { AlertTriangle, ChevronDown, ChevronRight, Flag, GripVertical } from 'lucide-react'
import type { Task, TaskStatusDefinition } from '../../../../shared/task'
import { Button } from '../../components/ui'
import { formatDateTime, formatEstimate, isDueToday } from './taskUtils'
import { MarkdownPreview } from './MarkdownDescription'
import { playUiSound } from '../../components/uiSounds'
import { displayName, tr } from '../../../../shared/i18n'

export function KanbanBoard({
  tasks,
  enteringTaskIds,
  statuses,
  currentTime,
  onMoveTask,
  onOpenDetails,
  groups,
  collapsedGroups,
  onToggleGroup
}: {
  tasks: Task[]
  /** Com grupos, o quadro ganha uma faixa recolhível por grupo; as colunas seguem os status. */
  groups?: TaskGroup[]
  collapsedGroups: Set<string>
  onToggleGroup: (id: string) => void
  enteringTaskIds: Set<string>
  statuses: TaskStatusDefinition[]
  currentTime: number
  onMoveTask: (task: Task, status: string) => void
  onOpenDetails: (task: Task) => void
}): React.JSX.Element {
  const priorityLabel = usePriorityLabel()
  const { preferences } = usePreferences()
  const humanDateOptions = {
    enabled: preferences.humanDateLabels,
    range: preferences.humanDateRange
  }
  const [draggingTaskId, setDraggingTaskId] = useState<string | null>(null)
  const [dropTarget, setDropTarget] = useState<string | null>(null)
  const columns = useMemo(() => {
    const statusNames = [...statuses]
      .sort((a, b) => a.position - b.position)
      .map((status) => status.name)
    for (const task of tasks) if (!statusNames.includes(task.status)) statusNames.push(task.status)
    return statusNames.map((name) => ({
      status: statuses.find((item) => item.name === name) ?? {
        name,
        color: 'var(--status-neutral)',
        position: statusNames.length,
        isInitial: false,
        isCompleted: false,
        isCancelled: false
      },
      tasks: tasks.filter((task) => task.status === name)
    }))
  }, [tasks, statuses])

  function moveByKeyboard(task: Task, direction: -1 | 1): void {
    const index = columns.findIndex((column) => column.status.name === task.status)
    const target = columns[index + direction]
    if (target) onMoveTask(task, target.status.name)
  }

  function renderCard(task: Task, status: TaskStatusDefinition): React.JSX.Element {
    const isClosed = status.isCompleted || status.isCancelled
    const dueDate = task.dueAt ? new Date(task.dueAt) : null
    const dueToday = Boolean(task.dueAt && !isClosed && isDueToday(task.dueAt, currentTime))
    const overdue = Boolean(dueDate && dueDate.getTime() < currentTime && !isClosed)
    const progress = task.subtaskProgress.total
      ? Math.round((task.subtaskProgress.completed / task.subtaskProgress.total) * 100)
      : null
    return (
      <article
        className={`kanban-card${draggingTaskId === task.id ? ' is-dragging' : ''}${status.isCancelled ? ' is-cancelled' : ''}${enteringTaskIds.has(task.id) ? ' task-entering' : ''}`}
        key={task.id}
        draggable
        tabIndex={0}
        aria-label={tr('kanbanBoard.useSetaEsquerdaOuDireita', {
          title: task.title,
          status: task.status
        })}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget) return
          if (event.key === 'ArrowLeft') {
            event.preventDefault()
            moveByKeyboard(task, -1)
          } else if (event.key === 'ArrowRight') {
            event.preventDefault()
            moveByKeyboard(task, 1)
          }
        }}
        onDragStart={(event) => {
          event.dataTransfer.effectAllowed = 'move'
          event.dataTransfer.setData('text/plain', task.id)
          setDraggingTaskId(task.id)
          playUiSound('kanbanGrab')
        }}
        onDragEnd={() => {
          setDraggingTaskId(null)
          setDropTarget(null)
          playUiSound('kanbanLeave')
        }}
      >
        <div className="kanban-card-heading">
          <Button
            variant="ghost"
            className="kanban-card-title"
            type="button"
            onClick={() => onOpenDetails(task)}
          >
            <span className="task-title-text">{task.title}</span>
          </Button>
          <GripVertical className="kanban-drag-handle" size={15} aria-hidden="true" />
        </div>
        <TaskOrigin task={task} />
        {task.description.trim() && (
          <div className="kanban-card-description">
            <MarkdownPreview value={task.description} />
          </div>
        )}
        <div className="kanban-card-badges">
          {task.priority && (
            <span className={`task-priority priority-${task.priority.toLowerCase()}`}>
              <Flag size={11} fill="currentColor" />
              {priorityLabel(task.priority)}
            </span>
          )}
          {task.estimatedSeconds !== null && (
            <span className="kanban-estimate">
              {tr('kanbanBoard.estimativa', { v: formatEstimate(task.estimatedSeconds) })}
            </span>
          )}
        </div>
        {task.tags.length > 0 && (
          <div className="kanban-card-tags">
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
        {task.dueAt && (
          <p
            className={`kanban-card-due${overdue ? ' overdue' : ''}${dueToday ? ' due-today' : ''}`}
          >
            {overdue && <AlertTriangle size={12} aria-hidden="true" />}
            {dueToday && <Flag size={12} aria-hidden="true" />}
            <span>{overdue ? tr('kanbanBoard.prazoVencido') : tr('boardTypes.prazo')}</span>
            <time dateTime={task.dueAt}>{formatDateTime(task.dueAt, humanDateOptions)}</time>
          </p>
        )}
        {progress !== null && (
          <div
            className="kanban-progress"
            aria-label={tr('kanbanBoard.deSubtarefasConcluidas', {
              completed: task.subtaskProgress.completed,
              total: task.subtaskProgress.total
            })}
          >
            <span>{tr('kanbanBoard.subtarefas')}</span>
            <div className="kanban-progress-track">
              <span style={{ width: `${progress}%` }} />
            </div>
            <span>
              {task.subtaskProgress.completed}/{task.subtaskProgress.total}
            </span>
          </div>
        )}
      </article>
    )
  }

  function dropHandlers(
    target: string,
    status: string
  ): Pick<React.HTMLAttributes<HTMLElement>, 'onDragOver' | 'onDragLeave' | 'onDrop'> {
    return {
      onDragOver: (event) => {
        event.preventDefault()
        event.dataTransfer.dropEffect = 'move'
        setDropTarget(target)
      },
      onDragLeave: (event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropTarget(null)
      },
      onDrop: (event) => {
        event.preventDefault()
        const taskId = event.dataTransfer.getData('text/plain') || draggingTaskId
        const task = tasks.find((item) => item.id === taskId)
        if (task && task.status !== status) onMoveTask(task, status)
        setDraggingTaskId(null)
        setDropTarget(null)
      }
    }
  }

  function renderHeader(status: TaskStatusDefinition, count: number): React.JSX.Element {
    return (
      <header className="kanban-column-header">
        <span
          className="kanban-status-dot"
          style={{ '--status-color': status.color } as React.CSSProperties}
          aria-hidden="true"
        />
        <h2>{displayName(status.name)}</h2>
        <span className="kanban-column-count">{count}</span>
      </header>
    )
  }

  return (
    <div
      className="kanban-scroll"
      role="region"
      aria-label={tr('kanbanBoard.quadroKanban')}
      tabIndex={0}
    >
      <div
        className={`kanban-board${groups ? ' with-lanes' : ''}${groups?.[0]?.id.startsWith('workspace:') ? ' by-workspace' : ''}`}
        style={{
          gridTemplateColumns: `repeat(${columns.length}, minmax(250px, 1fr))`,
          width: `max(100%, ${columns.length * 250 + Math.max(0, columns.length - 1) * 12}px)`
        }}
      >
        {groups ? (
          <>
            {columns.map(({ status, tasks: columnTasks }) => (
              <div className="kanban-column kanban-lane-column-header" key={status.name}>
                {renderHeader(status, columnTasks.length)}
              </div>
            ))}
            {groups.map((group) => (
              <Fragment key={group.id}>
                <h3 className="kanban-lane-heading">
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
                {!collapsedGroups.has(group.id) &&
                  columns.map(({ status }) => {
                    const target = `${group.id}/${status.name}`
                    return (
                      <section
                        className={`kanban-column kanban-lane-cell${dropTarget === target ? ' drag-over' : ''}`}
                        key={status.name}
                        aria-label={`${group.name}, ${status.name}`}
                        {...dropHandlers(target, status.name)}
                      >
                        <div className="kanban-column-cards">
                          {group.tasks
                            .filter((task) => task.status === status.name)
                            .map((task) => renderCard(task, status))}
                        </div>
                      </section>
                    )
                  })}
              </Fragment>
            ))}
          </>
        ) : (
          columns.map(({ status, tasks: columnTasks }) => (
            <section
              className={`kanban-column${dropTarget === status.name ? ' drag-over' : ''}`}
              key={status.name}
              aria-label={`${status.name}: ${columnTasks.length} ${columnTasks.length === 1 ? tr('profileDiffView.tarefa') : tr('kanbanBoard.tarefas')}`}
              {...dropHandlers(status.name, status.name)}
            >
              {renderHeader(status, columnTasks.length)}
              <div className="kanban-column-cards">
                {columnTasks.length === 0 ? (
                  <p className="kanban-column-empty">{tr('kanbanBoard.arrasteUmaTarefaParaCa')}</p>
                ) : (
                  columnTasks.map((task) => renderCard(task, status))
                )}
              </div>
            </section>
          ))
        )}
      </div>
    </div>
  )
}
