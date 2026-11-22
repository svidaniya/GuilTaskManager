export type TaskStatus = string

export interface TaskStatusDefinition {
  name: string
  color: string
  position: number
  isInitial: boolean
  isCompleted: boolean
  isCancelled: boolean
}

export interface TaskStatusInput {
  name: string
  color: string
  position?: number
  isInitial?: boolean
  isCompleted?: boolean
  isCancelled?: boolean
}

export interface Tag {
  id: string
  name: string
  color: string
}

export interface TagInput {
  name: string
  color: string
}

export const taskPriorities = ['Urgente', 'Alta', 'Normal', 'Baixa'] as const

export type TaskPriority = (typeof taskPriorities)[number]

export interface Task {
  id: string
  title: string
  status: TaskStatus
  position: number
  createdAt: string
  updatedAt: string
  completedAt: string | null
  description: string
  startAt: string | null
  dueAt: string | null
  estimatedSeconds: number | null
  priority: TaskPriority | null
  completeWhenSubtasksComplete: boolean
  tags: Tag[]
  subtasks: Task[]
  subtaskProgress: { completed: number; total: number }
}

export interface CreateTaskInput {
  title: string
  parentTaskId?: string
  description?: string
  startAt?: string | null
  dueAt?: string | null
  priority?: TaskPriority | null
}

export interface UpdateTaskInput {
  title: string
  status?: TaskStatus
  description?: string
  startAt?: string | null
  dueAt?: string | null
  estimatedSeconds?: number | null
  priority?: TaskPriority | null
  tagIds?: string[]
  completeWhenSubtasksComplete?: boolean
}

export interface TimeTrackerState {
  active: { taskId: string; startedAt: string } | null
  totals: Record<string, number>
}

export interface TimeSession {
  id: string
  taskId: string
  startedAt: string
  endedAt: string
  durationSeconds: number
}

export interface TimeSessionInput {
  startedAt: string
  endedAt: string
}

export interface TaskTemplateSubtask {
  title: string
}

export interface TaskTemplateContent {
  title: string
  description: string
  estimatedSeconds: number | null
  priority: TaskPriority | null
  tagIds: string[]
  startScheduleMode: 'fixed' | 'after' | null
  startDayOffset: number | null
  startFixedTime: string | null
  startElapsedMinutes: number | null
  dueScheduleMode: 'fixed' | 'after' | null
  dueDayOffset: number | null
  dueFixedTime: string | null
  dueElapsedMinutes: number | null
  subtasks: TaskTemplateSubtask[]
}

export interface TaskTemplate extends TaskTemplateContent {
  id: string
  name: string
  createdAt: string
  updatedAt: string
}

export interface SaveTaskTemplateInput {
  name: string
  content: TaskTemplateContent
}

export type RoutineFrequencyUnit = 'minutes' | 'hours' | 'days' | 'weekdays'
export type RoutineItemStatus = 'active' | 'paused' | 'ended' | 'failed'
export type RoutineStatus = 'active' | 'waiting' | 'paused' | 'ended' | 'failed'

export interface RoutineItem {
  id: string
  content: TaskTemplateContent
  frequency: 'once' | 'recurring'
  interval: number
  unit: RoutineFrequencyUnit
  weekdays: number[]
  dailyTime: string
  taskStartTime?: string
  taskDueTime?: string
  status: RoutineItemStatus
  nextRunAt: string | null
  addedAt: string
}

export interface TaskRoutine {
  id: string
  name: string
  icon?: string
  description: string
  startsAt: string
  endsAt: string | null
  runImmediately: boolean
  status: RoutineStatus
  items: RoutineItem[]
  pausedItemStates?: Record<string, RoutineItemStatus>
  setupPending?: boolean
}

export interface RoutineExecution {
  itemId: string
  occurrenceAt: string
  taskId: string | null
  error: string | null
  completedAt: string | null
}
