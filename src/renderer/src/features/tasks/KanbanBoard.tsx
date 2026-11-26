import { usePreferences, usePriorityLabel } from '../settings/preferencesContext'
import { useMemo, useState } from 'react'
import { AlertTriangle, ChevronLeft, ChevronRight, Flag, GripVertical } from 'lucide-react'
import type { Task, TaskStatusDefinition } from '../../../../shared/task'
import { Button } from '../../components/ui'
import { formatDateTime, formatEstimate, isDueToday } from './taskUtils'
import { MarkdownPreview } from './MarkdownDescription'
import { playUiSound } from '../../components/uiSounds'

export function KanbanBoard({
  tasks,
  enteringTaskIds,
  statuses,
  currentTime,
  onMoveTask,
  onOpenDetails
}: {
  tasks: Task[]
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
  const [dropStatus, setDropStatus] = useState<string | null>(null)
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

  return (
    <div className="kanban-scroll" role="region" aria-label="Quadro Kanban" tabIndex={0}>
      <div
        className="kanban-board"
        style={{
          gridTemplateColumns: `repeat(${columns.length}, minmax(250px, 1fr))`,
          width: `max(100%, ${columns.length * 250 + Math.max(0, columns.length - 1) * 12}px)`
        }}
      >
        {columns.map(({ status, tasks: columnTasks }) => (
          <section
            className={`kanban-column${dropStatus === status.name ? ' drag-over' : ''}`}
            key={status.name}
            aria-label={`${status.name}: ${columnTasks.length} ${columnTasks.length === 1 ? 'tarefa' : 'tarefas'}`}
            onDragOver={(event) => {
              event.preventDefault()
              event.dataTransfer.dropEffect = 'move'
              setDropStatus(status.name)
            }}
            onDragLeave={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null))
                setDropStatus(null)
            }}
            onDrop={(event) => {
              event.preventDefault()
              const taskId = event.dataTransfer.getData('text/plain') || draggingTaskId
              const task = tasks.find((item) => item.id === taskId)
              if (task && task.status !== status.name) onMoveTask(task, status.name)
              setDraggingTaskId(null)
              setDropStatus(null)
            }}
          >
            <header className="kanban-column-header">
              <span
                className="kanban-status-dot"
                style={{ '--status-color': status.color } as React.CSSProperties}
                aria-hidden="true"
              />
              <h2>{status.name}</h2>
              <span className="kanban-column-count">{columnTasks.length}</span>
            </header>
            <div className="kanban-column-cards">
              {columnTasks.length === 0 ? (
                <p className="kanban-column-empty">Arraste uma tarefa para cá</p>
              ) : (
                columnTasks.map((task) => {
                  const isClosed = status.isCompleted || status.isCancelled
                  const dueDate = task.dueAt ? new Date(task.dueAt) : null
                  const dueToday = Boolean(
                    task.dueAt && !isClosed && isDueToday(task.dueAt, currentTime)
                  )
                  const overdue = Boolean(dueDate && dueDate.getTime() < currentTime && !isClosed)
                  const progress = task.subtaskProgress.total
                    ? Math.round(
                        (task.subtaskProgress.completed / task.subtaskProgress.total) * 100
                      )
                    : null
                  return (
                    <article
                      className={`kanban-card${draggingTaskId === task.id ? ' is-dragging' : ''}${status.isCancelled ? ' is-cancelled' : ''}${enteringTaskIds.has(task.id) ? ' task-entering' : ''}`}
                      key={task.id}
                      draggable
                      tabIndex={0}
                      aria-label={`${task.title}, ${task.status}. Use seta esquerda ou direita para mover entre status.`}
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
                        setDropStatus(null)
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
                      {task.description.trim() && (
                        <div className="kanban-card-description"><MarkdownPreview value={task.description} /></div>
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
                            Estimativa {formatEstimate(task.estimatedSeconds)}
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
                          <span>{overdue ? 'Prazo vencido' : 'Prazo'}</span>
                          <time dateTime={task.dueAt}>
                            {formatDateTime(task.dueAt, humanDateOptions)}
                          </time>
                        </p>
                      )}
                      {progress !== null && (
                        <div
                          className="kanban-progress"
                          aria-label={`${task.subtaskProgress.completed} de ${task.subtaskProgress.total} subtarefas concluídas`}
                        >
                          <span>Subtarefas</span>
                          <div className="kanban-progress-track">
                            <span style={{ width: `${progress}%` }} />
                          </div>
                          <span>
                            {task.subtaskProgress.completed}/{task.subtaskProgress.total}
                          </span>
                        </div>
                      )}
                      <div className="kanban-card-footer">
                        <div
                          className="kanban-keyboard-move"
                          aria-label="Mover tarefa entre status"
                        >
                          <span>Mover</span>
                          <button
                            type="button"
                            title="Mover para o status anterior"
                            aria-label={`Mover ${task.title} para ${columns[columns.findIndex((column) => column.status.name === task.status) - 1]?.status.name ?? 'o status anterior'}`}
                            disabled={
                              columns.findIndex((column) => column.status.name === task.status) ===
                              0
                            }
                            onClick={() => moveByKeyboard(task, -1)}
                          >
                            <ChevronLeft size={13} />
                          </button>
                          <button
                            type="button"
                            title="Mover para o próximo status"
                            aria-label={`Mover ${task.title} para ${columns[columns.findIndex((column) => column.status.name === task.status) + 1]?.status.name ?? 'o próximo status'}`}
                            disabled={
                              columns.findIndex((column) => column.status.name === task.status) ===
                              columns.length - 1
                            }
                            onClick={() => moveByKeyboard(task, 1)}
                          >
                            <ChevronRight size={13} />
                          </button>
                        </div>
                      </div>
                    </article>
                  )
                })
              )}
            </div>
          </section>
        ))}
      </div>
    </div>
  )
}
