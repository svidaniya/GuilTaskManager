import type {
  TaskPriority,
  TaskTemplateContent,
  RoutineItem,
  RoutineItemStatus,
  RoutineStatus
} from './task'

export type JsonValue =
  string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue }
export interface AppSettingData {
  key: string
  value: JsonValue
}
export interface TaskStatusData {
  name: string
  color: string
  position?: number
  isInitial?: boolean
  isCompleted?: boolean
  isCancelled?: boolean
}
export interface TaskData {
  title: string
  statusName: string
  description?: string
  position?: number
  startAt?: Date | null
  dueAt?: Date | null
  estimatedSeconds?: number | null
  priority?: TaskPriority | null
  parentTaskId?: string | null
  completedAt?: Date | null
  completeWhenSubtasksComplete?: boolean
}
export type TaskInput = Omit<TaskData, 'statusName' | 'completedAt'> & { statusName?: string }
export interface TagData {
  name: string
  color: string
}
export interface TaskTagData {
  taskId: string
  tagId: string
}
export interface TimeEntryData {
  taskId: string
  startedAt?: Date
  endedAt?: Date | null
}
export interface TimeAdjustmentData {
  taskId: string
  seconds: number
}
export type TaskTemplateData = Partial<TaskTemplateContent> & { name: string; title: string }
export interface TaskRoutineData {
  workspaceId?: string
  name: string
  icon?: string | null
  description?: string
  startsAt: Date
  endsAt?: Date | null
  runImmediately?: boolean
  status?: RoutineStatus
  items?: RoutineItem[]
  pausedItemStates?: Record<string, RoutineItemStatus>
  setupPending?: boolean
}
export interface RoutineExecutionData {
  itemId: string
  occurrenceAt: Date
  taskId?: string | null
  error?: string | null
  completedAt?: Date | null
}
export interface TaskFilters {
  workspaceId?: string
  statusName?: string
  parentTaskId?: string | null
  priority?: TaskPriority
}
export interface TaskTagId {
  taskId: string
  tagId: string
}
export interface RoutineExecutionId {
  itemId: string
  occurrenceAt: Date
}
