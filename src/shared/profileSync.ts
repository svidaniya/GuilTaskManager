export const PROFILE_JSON_FORMAT_VERSION = 1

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
  taskStatuses: ProfileTaskStatus[]
  tags: ProfileTag[]
  tasks: ProfileTask[]
  taskTags: ProfileTaskTag[]
  timeEntries: ProfileTimeEntry[]
  timeAdjustments: ProfileTimeAdjustment[]
  taskTemplates: ProfileTaskTemplate[]
  routines: ProfileRoutine[]
  routineExecutions: ProfileRoutineExecution[]
}

export interface ProfileImportResult {
  taskStatuses: number
  tags: number
  tasks: number
  taskTags: number
  timeEntries: number
  timeAdjustments: number
  taskTemplates: number
  routines: number
  routineExecutions: number
  settings: number
}
