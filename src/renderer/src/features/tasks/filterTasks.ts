import type { Task, TaskStatusDefinition, TimeTrackerState } from '../../../../shared/task'
import { parseDuration } from './taskUtils'

export const NO_PRIORITY_FILTER = '__sem_prioridade__'

export type DueDatePreset = 'overdue' | 'today' | 'no-due-date'

export interface TaskFiltersState {
  query: string
  statuses: string[]
  priorities: string[]
  tagIds: string[]
  duePresets: DueDatePreset[]
  dueFrom: string
  dueTo: string
  estimateMin: string
  estimateMax: string
  trackedMin: string
  trackedMax: string
}

export const EMPTY_TASK_FILTERS: TaskFiltersState = {
  query: '',
  statuses: [],
  priorities: [],
  tagIds: [],
  duePresets: [],
  dueFrom: '',
  dueTo: '',
  estimateMin: '',
  estimateMax: '',
  trackedMin: '',
  trackedMax: ''
}

function parseFilterDuration(value: string): number | null {
  if (!value.trim()) return null
  try {
    return parseDuration(value)
  } catch {
    return null
  }
}

function sameLocalDay(first: Date, second: Date): boolean {
  return (
    first.getFullYear() === second.getFullYear() &&
    first.getMonth() === second.getMonth() &&
    first.getDate() === second.getDate()
  )
}

export function getTrackedSeconds(taskId: string, tracker: TimeTrackerState, now: number): number {
  const activeSeconds =
    tracker.active?.taskId === taskId
      ? Math.max(0, Math.floor((now - new Date(tracker.active.startedAt).getTime()) / 1000))
      : 0
  return (tracker.totals[taskId] ?? 0) + activeSeconds
}

export function filterTasks(
  tasks: Task[],
  filters: TaskFiltersState,
  tracker: TimeTrackerState,
  statuses: TaskStatusDefinition[],
  now: number
): Task[] {
  const query = filters.query.trim().toLocaleLowerCase('pt-BR')
  const selectedDuePresets = new Set(filters.duePresets)
  const selectedTags = new Set(filters.tagIds)
  const selectedStatuses = new Set(filters.statuses)
  const selectedPriorities = new Set(filters.priorities)
  const selectedEstimateMin = parseFilterDuration(filters.estimateMin)
  const selectedEstimateMax = parseFilterDuration(filters.estimateMax)
  const selectedTrackedMin = parseFilterDuration(filters.trackedMin)
  const selectedTrackedMax = parseFilterDuration(filters.trackedMax)
  const nowDate = new Date(now)
  const todayStart = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate())
  const dueFrom = filters.dueFrom ? new Date(filters.dueFrom).getTime() : null
  const dueTo = filters.dueTo ? new Date(filters.dueTo).getTime() : null

  return tasks.filter((task) => {
    if (query && !`${task.title}\n${task.description}`.toLocaleLowerCase('pt-BR').includes(query))
      return false
    if (selectedStatuses.size && !selectedStatuses.has(task.status)) return false

    if (selectedPriorities.size) {
      const priorityValue = task.priority ?? NO_PRIORITY_FILTER
      if (!selectedPriorities.has(priorityValue)) return false
    }

    if (selectedTags.size && !task.tags.some((tag) => selectedTags.has(tag.id))) return false

    if (selectedDuePresets.size) {
      const due = task.dueAt ? new Date(task.dueAt) : null
      const isOverdue = Boolean(
        due &&
        due < todayStart &&
        !statuses.find((status) => status.name === task.status)?.isCompleted &&
        !statuses.find((status) => status.name === task.status)?.isCancelled
      )
      const matchesPreset =
        (selectedDuePresets.has('overdue') && isOverdue) ||
        (selectedDuePresets.has('today') && due !== null && sameLocalDay(due, nowDate)) ||
        (selectedDuePresets.has('no-due-date') && due === null)
      if (!matchesPreset) return false
    }

    if (dueFrom !== null || dueTo !== null) {
      if (!task.dueAt) return false
      const dueTime = new Date(task.dueAt).getTime()
      if (!Number.isFinite(dueTime)) return false
      if (dueFrom !== null && Number.isFinite(dueFrom) && dueTime < dueFrom) return false
      if (dueTo !== null && Number.isFinite(dueTo) && dueTime > dueTo) return false
    }

    if (selectedEstimateMin !== null || selectedEstimateMax !== null) {
      if (task.estimatedSeconds === null) return false
      if (selectedEstimateMin !== null && task.estimatedSeconds < selectedEstimateMin) return false
      if (selectedEstimateMax !== null && task.estimatedSeconds > selectedEstimateMax) return false
    }

    if (selectedTrackedMin !== null || selectedTrackedMax !== null) {
      const spent = getTrackedSeconds(task.id, tracker, now)
      if (selectedTrackedMin !== null && spent < selectedTrackedMin) return false
      if (selectedTrackedMax !== null && spent > selectedTrackedMax) return false
    }

    return true
  })
}
