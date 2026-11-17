export const taskStatuses = [
  'Pendente',
  'Em andamento',
  'Pausada',
  'Concluída',
  'Cancelada'
] as const

export type TaskStatus = (typeof taskStatuses)[number]

export const taskPriorities = ['Urgente', 'Alta', 'Normal', 'Baixa'] as const

export type TaskPriority = (typeof taskPriorities)[number]

export interface Task {
  id: string
  title: string
  status: TaskStatus
  position: number
  createdAt: string
  updatedAt: string
  description: string
  startAt: string | null
  dueAt: string | null
  estimatedMinutes: number | null
  priority: TaskPriority
}

export interface CreateTaskInput {
  title: string
}

export interface UpdateTaskInput {
  title: string
  description?: string
  startAt?: string | null
  dueAt?: string | null
  estimatedMinutes?: number | null
  priority?: TaskPriority
}
