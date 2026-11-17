import type { TaskStatusInput } from './task'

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
    throw new Error(`${name} deve ser um inteiro maior ou igual a 0.`)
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
    name: 'Em andamento',
    color: '#8b7cf6',
    position: 1,
    isInitial: false,
    isCompleted: false,
    isCancelled: false
  },
  {
    name: 'Pausada',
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
  throw new Error(`MAX_TASK_STATUSES não pode ser menor que ${MIN_TASK_STATUSES}.`)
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
