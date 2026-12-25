import type { WorkspaceIcon } from './workspace'
import type { ProfileEntityKey } from './profileEntities'

export const PROFILE_JSON_FORMAT_VERSION = 3
export const GENERAL_WORKSPACE_TIMESTAMP = '1970-01-01T00:00:00.000Z'

export interface ProfileWorkspace {
  id: string
  name: string
  icon: WorkspaceIcon
  description: string
  isDefault: boolean
  createdAt: string
  updatedAt: string
}

export interface ProfileTaskStatus {
  name: string
  color: string
  position: number
  isInitial: boolean
  isCompleted: boolean
  isCancelled: boolean
}

export interface ProfileTag {
  id: string
  name: string
  color: string
}

export interface ProfileTask {
  id: string
  workspaceId: string
  title: string
  statusName: string
  position: number
  createdAt: string
  updatedAt: string
  description: string
  startAt: string | null
  dueAt: string | null
  estimatedSeconds: number | null
  priority: import('./task').TaskPriority | null
  completedAt: string | null
  completeWhenSubtasksComplete: boolean
  parentTaskId: string | null
}

export interface ProfileTaskBoard {
  taskId: string
  content: import('./board').BoardContent
  updatedAt: string
}

export interface ProfileTaskTag {
  taskId: string
  tagId: string
}

export interface ProfileTimeEntry {
  id: string
  taskId: string
  startedAt: string
  endedAt: string | null
}

export interface ProfileTimeAdjustment {
  id: string
  taskId: string
  seconds: number
  createdAt: string
}

export interface ProfileTaskTemplate {
  id: string
  name: string
  title: string
  description: string
  priority: import('./task').TaskPriority | null
  estimatedSeconds: number | null
  tagIds: string[]
  subtasks: import('./task').TaskTemplateSubtask[]
  board?: import('./board').BoardContent | null
  startScheduleMode: 'fixed' | 'after' | null
  startDayOffset: number | null
  startFixedTime: string | null
  startElapsedMinutes: number | null
  dueScheduleMode: 'fixed' | 'after' | null
  dueDayOffset: number | null
  dueFixedTime: string | null
  dueElapsedMinutes: number | null
  createdAt: string
  updatedAt: string
}

export interface ProfileRoutine {
  id: string
  workspaceId: string
  name: string
  icon: string | null
  description: string
  startsAt: string
  endsAt: string | null
  runImmediately: boolean
  status: import('./task').RoutineStatus
  items: import('./task').RoutineItem[]
  pausedItemStates: Record<string, import('./task').RoutineItemStatus>
  setupPending: boolean
  updatedAt: string
}

export interface ProfileRoutineExecution {
  itemId: string
  occurrenceAt: string
  taskId: string | null
  error: string | null
  completedAt: string | null
}

export interface ProfileJson {
  formatVersion: number
  exportedAt: string
  appVersion: string
  profile: { name: string }
  settings: Record<string, import('./api').JsonValue>
  workspaces: ProfileWorkspace[]
  taskStatuses: ProfileTaskStatus[]
  tags: ProfileTag[]
  tasks: ProfileTask[]
  taskBoards: ProfileTaskBoard[]
  taskTags: ProfileTaskTag[]
  timeEntries: ProfileTimeEntry[]
  timeAdjustments: ProfileTimeAdjustment[]
  taskTemplates: ProfileTaskTemplate[]
  routines: ProfileRoutine[]
  routineExecutions: ProfileRoutineExecution[]
}

export type ProfileEntityCounts = Record<ProfileEntityKey, number>

export interface ProfileImportResult extends ProfileEntityCounts {
  settings: number
}
