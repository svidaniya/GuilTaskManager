import { TaskOrigin } from './TaskOrigin'
import { BoardButton } from '../board/BoardButton'
import { usePreferences, usePriorityLabel } from '../settings/preferencesContext'
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Eye,
  Flag,
  Trash2
} from 'lucide-react'
import type { Task, TaskStatusDefinition } from '../../../../shared/task'
import { Button } from '../../components/ui'
import { formatDateTime, formatEstimate, isDueToday } from './taskUtils'
import { StatusPicker } from './StatusPicker'
import { TimeTrackerControl } from './TimeTrackerControl'
import type { TaskGroup, TaskSortField } from './organizeTasks'
import { tr } from '../../../../shared/i18n'

export function TaskTable({
  tasks,
  enteringTaskIds,
  exitingTaskIds,
  groups,
  grouped,
  field,
  direction,
  onSort,
  onStatusChange,
  onOpenDetails,
  onDelete,
  onDeleteGroup,
  statuses,
  tracker,
  currentTime,
  onTrackerToggle,
  trackerDisabled,
  collapsedGroups,
  onToggleGroup
}: {
  tasks: Task[]
  enteringTaskIds: Set<string>
  exitingTaskIds: Set<string>
  groups: TaskGroup[]
  grouped: boolean
  field: TaskSortField
  direction: 'asc' | 'desc'
  onSort: (field: TaskSortField) => void
  onStatusChange: (task: Task, status: string) => void
  onOpenDetails: (task: Task) => void
  onDelete: (task: Task) => void
  onDeleteGroup: (name: string, tasks: Task[]) => void
  statuses: TaskStatusDefinition[]
  tracker: { active: { taskId: string; startedAt: string } | null; totals: Record<string, number> }
  currentTime: number
  onTrackerToggle: (taskId: string, active: boolean) => void
  trackerDisabled: boolean
  collapsedGroups: Set<string>
  onToggleGroup: (name: string) => void
}): React.JSX.Element {
  const priorityLabel = usePriorityLabel()
  const { preferences } = usePreferences()
  const humanDateOptions = {
    enabled: preferences.humanDateLabels,
    range: preferences.humanDateRange
  }
  function header(label: string, sortField?: TaskSortField): React.JSX.Element {
    const selected = sortField === field
    return (
      <th
        scope="col"
        aria-sort={selected ? (direction === 'asc' ? 'ascending' : 'descending') : undefined}
      >
        <button
          className={`task-table-sort${selected ? ' selected' : ''}`}
          type="button"
          onClick={() => sortField && onSort(sortField)}
          disabled={!sortField}
          aria-label={sortField ? tr('taskTable.ordenarPor', { label }) : undefined}
        >
          {label}
          {selected && (direction === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
        </button>
      </th>
    )
  }

  function row(task: Task): React.JSX.Element {
    const active = tracker.active?.taskId === task.id
    const status = statuses.find((item) => item.name === task.status)
    const isClosed = Boolean(status?.isCompleted || status?.isCancelled)
    const dueTime = task.dueAt ? Date.parse(task.dueAt) : Number.NaN
    const overdue = Boolean(task.dueAt && !isClosed && dueTime < currentTime)
    const dueToday = Boolean(task.dueAt && !isClosed && isDueToday(task.dueAt, currentTime))
    return (
      <tr
        key={task.id}
        className={`task-table-row${status?.isCancelled ? ' cancelled' : ''}${enteringTaskIds.has(task.id) ? ' task-entering' : ''}${exitingTaskIds.has(task.id) ? ' task-exiting' : ''}`}
      >
        <td className="task-table-title-cell">
          <Button
            variant="ghost"
            className="task-table-title"
            type="button"
            onClick={() => onOpenDetails(task)}
            title={tr('ganttBoard.abrirDetalhesDaTarefa')}
          >
            <span className="task-title-text">{task.title}</span>
          </Button>
          <TaskOrigin task={task} />
        </td>
        <td>
          <div className="task-table-status">
            <StatusPicker
              status={task.status}
              statuses={statuses}
              onChange={(value) => onStatusChange(task, value)}
            />
            <span>{task.status}</span>
          </div>
        </td>
        <td>
          {task.priority ? (
            <span className={`task-priority priority-${task.priority.toLowerCase()}`}>
              <Flag size={11} fill="currentColor" />
              {priorityLabel(task.priority)}
            </span>
          ) : (
            <span className="task-table-empty">—</span>
          )}
        </td>
        <td>
          <div className="task-table-tags">
            {task.tags.length ? (
              task.tags.map((tag) => (
                <span
                  className="task-tag-chip"
                  key={tag.id}
                  style={{ '--tag-color': tag.color } as React.CSSProperties}
                >
                  {tag.name}
                </span>
              ))
            ) : (
              <span className="task-table-empty">—</span>
            )}
          </div>
        </td>
        <td>
          {task.startAt ? (
            <time dateTime={task.startAt}>{formatDateTime(task.startAt, humanDateOptions)}</time>
          ) : (
            <span className="task-table-empty">—</span>
          )}
        </td>
        <td>
          {task.dueAt ? (
            <span
              className={`task-table-due${overdue ? ' overdue' : ''}${dueToday ? ' due-today' : ''}`}
            >
              {overdue && <AlertTriangle size={12} aria-hidden="true" />}
              {dueToday && <Flag size={12} aria-hidden="true" />}
              <time dateTime={task.dueAt}>{formatDateTime(task.dueAt, humanDateOptions)}</time>
            </span>
          ) : (
            <span className="task-table-empty">—</span>
          )}
        </td>
        <td>
          {task.estimatedSeconds !== null ? (
            formatEstimate(task.estimatedSeconds)
          ) : (
            <span className="task-table-empty">—</span>
          )}
        </td>
        <td>
          <TimeTrackerControl
            taskId={task.id}
            taskTitle={task.title}
            active={active}
            startedAt={active ? (tracker.active?.startedAt ?? null) : null}
            totalSeconds={tracker.totals[task.id] ?? 0}
            currentTime={currentTime}
            disabled={
              (Boolean(status?.isCompleted || status?.isCancelled) && !active) || trackerDisabled
            }
            onToggle={onTrackerToggle}
            compact
          />
        </td>
        <td>
          <div className="task-table-actions">
            <BoardButton task={task} />
            <Button
              variant="ghost"
              className="task-table-edit"
              type="button"
              iconOnly
              aria-label={tr('taskRow.visualizar', { title: task.title })}
              title={tr('taskDetailsDialog.visualizarTarefa')}
              onClick={() => onOpenDetails(task)}
            >
              <Eye size={14} />
            </Button>
            <Button
              variant="ghost"
              className="task-table-edit delete-action"
              type="button"
              iconOnly
              aria-label={tr('taskDetailsDialog.excluir', { title: task.title })}
              onClick={() => onDelete(task)}
            >
              <Trash2 size={14} />
            </Button>
          </div>
        </td>
      </tr>
    )
  }

  return (
    <div
      className="task-table-scroll"
      role="region"
      aria-label={tr('taskTable.tabelaDeTarefas')}
      tabIndex={0}
    >
      <table className="task-table">
        <thead>
          <tr>
            {header(tr('boardTypes.tarefa'), 'title')}
            {header('Status')}
            {header(tr('taskDetailsDialog.prioridade'), 'priority')}
            {header('Tags')}
            {header(tr('ganttBoard.inicio2'), 'startAt')}
            {header(tr('boardTypes.prazo'), 'dueAt')}
            {header(tr('taskDetailsDialog.estimativa'), 'estimatedSeconds')}
            {header(tr('taskFilters.tempoGasto3'), 'tracked')}
            {header('')}
          </tr>
        </thead>
        {grouped ? (
          groups.map((group) => (
            <tbody key={group.id}>
              <tr className="task-table-group-row">
                <th colSpan={9}>
                  <div className="task-table-group-heading">
                    <button
                      type="button"
                      className="task-table-group-toggle"
                      aria-expanded={!collapsedGroups.has(group.id)}
                      onClick={() => onToggleGroup(group.id)}
                    >
                      {collapsedGroups.has(group.id) ? (
                        <ChevronRight size={14} />
                      ) : (
                        <ChevronDown size={14} />
                      )}
                      <span>{group.name}</span>
                      <span className="task-status-group-count">{group.tasks.length}</span>
                    </button>
                    <Button
                      variant="ghost"
                      className="task-group-delete"
                      type="button"
                      iconOnly
                      aria-label={tr('taskTable.excluirTodasAsTarefasDo', { name: group.name })}
                      title={tr('taskTable.excluirTarefasDesteAgrupamento')}
                      onClick={() => onDeleteGroup(group.name, group.tasks)}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </Button>
                  </div>
                </th>
              </tr>
              {!collapsedGroups.has(group.id) && group.tasks.map(row)}
            </tbody>
          ))
        ) : (
          <tbody>{tasks.map(row)}</tbody>
        )}
      </table>
    </div>
  )
}
