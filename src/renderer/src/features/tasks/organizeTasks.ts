import type {
  Tag,
  Task,
  TaskPriority,
  TaskStatusDefinition,
  TimeTrackerState
} from '../../../../shared/task'
import {
  DEFAULT_TASK_ORGANIZATION,
  PRIORITIES,
  type SortDirection,
  type TaskGroupBy,
  type TaskOrganization,
  type TaskSortField
} from '../../../../shared/preferences'

export { DEFAULT_TASK_ORGANIZATION }
export type { SortDirection, TaskGroupBy, TaskOrganization, TaskSortField }
export const TASK_ORGANIZATION_STORAGE_KEY = 'guil.taskOrganization'
export const TASK_COLLAPSED_GROUPS_STORAGE_KEY = 'guil.taskCollapsedGroups'

export function readTaskOrganization(): TaskOrganization {
  try {
    const saved = localStorage.getItem(TASK_ORGANIZATION_STORAGE_KEY)
    if (!saved) return DEFAULT_TASK_ORGANIZATION
    const value = JSON.parse(saved) as Partial<TaskOrganization> & { groupByStatus?: unknown }
    const fields: TaskSortField[] = [
      'title',
      'priority',
      'startAt',
      'dueAt',
      'estimatedSeconds',
      'tracked',
      'createdAt'
    ]
    return {
      field: fields.includes(value.field as TaskSortField)
        ? (value.field as TaskSortField)
        : DEFAULT_TASK_ORGANIZATION.field,
      direction: value.direction === 'desc' ? 'desc' : 'asc',
      groupBy:
        value.groupBy === 'status' || value.groupBy === 'tag' || value.groupBy === 'priority'
          ? value.groupBy
          : value.groupBy === 'none' || value.groupBy === undefined
            ? value.groupByStatus === true
              ? 'status'
              : 'none'
            : 'none'
    }
  } catch {
    return DEFAULT_TASK_ORGANIZATION
  }
}

export function readCollapsedTaskGroups(): Set<string> {
  try {
    const saved = localStorage.getItem(TASK_COLLAPSED_GROUPS_STORAGE_KEY)
    if (!saved) return new Set()
    const groups: unknown = JSON.parse(saved)
    return new Set(
      Array.isArray(groups) ? groups.filter((name): name is string => typeof name === 'string') : []
    )
  } catch {
    return new Set()
  }
}

export function sortTasks(
  tasks: Task[],
  organization: TaskOrganization,
  tracker: TimeTrackerState,
  now: number
): Task[] {
  const direction = organization.direction === 'asc' ? 1 : -1
  return [...tasks].sort((left, right) => {
    const a = sortValue(left, organization.field, tracker, now)
    const b = sortValue(right, organization.field, tracker, now)
    if (a === null || b === null) return a === b ? 0 : a === null ? 1 : -1
    if (typeof a === 'string' && typeof b === 'string')
      return direction * a.localeCompare(b, 'pt-BR', { sensitivity: 'base' })
    return direction * ((a as number) - (b as number))
  })
}

function sortValue(
  task: Task,
  field: TaskSortField,
  tracker: TimeTrackerState,
  now: number
): string | number | null {
  switch (field) {
    case 'title':
      return task.title
    case 'priority':
      return task.priority ? ['Urgente', 'Alta', 'Normal', 'Baixa'].indexOf(task.priority) : null
    case 'startAt':
      return task.startAt ? Date.parse(task.startAt) : null
    case 'dueAt':
      return task.dueAt ? Date.parse(task.dueAt) : null
    case 'estimatedSeconds':
      return task.estimatedSeconds
    case 'tracked':
      return (
        (tracker.totals[task.id] ?? 0) +
        (tracker.active?.taskId === task.id
          ? Math.max(0, Math.floor((now - Date.parse(tracker.active.startedAt)) / 1000))
          : 0)
      )
    case 'createdAt':
      return Date.parse(task.createdAt)
  }
}

export interface TaskGroup {
  id: string
  name: string
  tasks: Task[]
}

export function groupTasks(
  tasks: Task[],
  groupBy: TaskGroupBy,
  statuses: TaskStatusDefinition[],
  tags: Tag[],
  priorityLabel: (priority: TaskPriority | null) => string
): TaskGroup[] {
  if (groupBy === 'status') {
    const names = [...statuses].sort((a, b) => a.position - b.position).map((status) => status.name)
    for (const task of tasks) if (!names.includes(task.status)) names.push(task.status)
    return names
      .map((name) => ({
        id: name,
        name,
        tasks: tasks.filter((task) => task.status === name)
      }))
      .filter((group) => group.tasks.length > 0)
  }

  if (groupBy === 'priority') {
    const priorities: (TaskPriority | null)[] = [...PRIORITIES, null]
    return priorities
      .map((priority) => ({
        id: `priority:${priority ?? 'none'}`,
        name: priorityLabel(priority),
        tasks: tasks.filter((task) => task.priority === priority)
      }))
      .filter((group) => group.tasks.length > 0)
  }

  if (groupBy === 'tag') {
    const groups = tags
      .map((tag) => ({
        id: `tag:${tag.id}`,
        name: tag.name,
        tasks: tasks.filter((task) => task.tags.some((taskTag) => taskTag.id === tag.id))
      }))
      .filter((group) => group.tasks.length > 0)
    const untagged = tasks.filter((task) => task.tags.length === 0)
    if (untagged.length) groups.push({ id: 'tag:none', name: 'Sem tag', tasks: untagged })
    return groups
  }

  return []
}
