import type { TaskStatusInput } from './task'
import { tr } from './i18n'

export const MAX_TASK_TITLE_LENGTH = 500
export const MAX_TASK_DESCRIPTION_LENGTH = 10_000
export const MAX_ROUTINE_DESCRIPTION_LENGTH = MAX_TASK_DESCRIPTION_LENGTH
export const MAX_TEMPLATE_NAME_LENGTH = 200
export const MAX_ROUTINE_NAME_LENGTH = 200
export const MAX_PROFILE_NAME_LENGTH = 40
export const MAX_WORKSPACE_NAME_LENGTH = 80
export const MAX_WORKSPACE_DESCRIPTION_LENGTH = 500
export const MAX_PROFILE_AVATAR_SIZE_MB = 2
export const MAX_PROFILE_AVATAR_SIZE_BYTES = MAX_PROFILE_AVATAR_SIZE_MB * 1024 * 1024
// A 2 MB image takes about 2.8 million base64 characters, plus the data URL header.
// Keep the existing API ceiling, which allows room for that encoding overhead.
export const MAX_PROFILE_AVATAR_DATA_URL_LENGTH = 3_000_000
export const MAX_TEMPLATE_SUBTASKS = 500
export const MAX_SCHEDULE_DAY_OFFSET = 36_500
export const HOURS_PER_DAY = 24
export const MINUTES_PER_HOUR = 60
export const MINUTES_PER_DAY = HOURS_PER_DAY * MINUTES_PER_HOUR
export const MAX_SCHEDULE_ELAPSED_MINUTES = MINUTES_PER_DAY - 1
export const DEFAULT_SCHEDULE_TIME = '09:00'

/** Set a limit to 0 to allow any number of items. */
export const MAX_TAGS_PER_TASK = 3
export const MAX_TAGS = 10
export const MAX_TASK_STATUSES = 10

for (const [name, limit] of [
  ['MAX_TAGS_PER_TASK', MAX_TAGS_PER_TASK],
  ['MAX_TAGS', MAX_TAGS],
  ['MAX_TASK_STATUSES', MAX_TASK_STATUSES]
] as const) {
  if (!Number.isSafeInteger(limit) || limit < 0) {
    throw new Error(tr('config.deveSerUmInteiroMaior', { name }))
  }
}

export const DEFAULT_TASK_STATUSES: readonly Required<TaskStatusInput>[] = [
  {
    name: 'Pendente',
    color: '#8d909b',
    position: 0,
    isInitial: true,
    isCompleted: false,
    isCancelled: false
  },
  {
    get name() {
      return tr('taskTimeSection.emAndamento')
    },
    color: '#8b7cf6',
    position: 1,
    isInitial: false,
    isCompleted: false,
    isCancelled: false
  },
  {
    get name() {
      return tr('routinesPage.pausada')
    },
    color: '#e1b345',
    position: 2,
    isInitial: false,
    isCompleted: false,
    isCancelled: false
  },
  {
    name: 'Concluída',
    color: '#57c58b',
    position: 3,
    isInitial: false,
    isCompleted: true,
    isCancelled: false
  },
  {
    name: 'Cancelada',
    color: '#858a99',
    position: 4,
    isInitial: false,
    isCompleted: false,
    isCancelled: true
  }
]

export const MIN_TASK_STATUSES = DEFAULT_TASK_STATUSES.length

if (Number(MAX_TASK_STATUSES) !== 0 && Number(MAX_TASK_STATUSES) < Number(MIN_TASK_STATUSES)) {
  throw new Error(tr('config.maxTaskStatusesNaoPode', { MIN_TASK_STATUSES }))
}

export const COLOR_PICKER_COLORS = [
  '#8b7cf6',
  '#5a9ee8',
  '#42b8a0',
  '#57a66c',
  '#d19b45',
  '#e07878',
  '#ce72ad',
  '#9b83bd',
  '#8892a3',
  '#d5d9e2'
] as const

export function isLimitReached(limit: number, currentCount: number): boolean {
  return limit > 0 && currentCount >= limit
}
