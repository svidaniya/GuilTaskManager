import { database } from './database'
import type { Task } from '../prisma/generated/client'
import type { TaskData, TaskFilters } from '../shared/api'
export type { Task } from '../prisma/generated/client'

export function create(data: TaskData & { workspaceId: string }): Promise<Task> {
  return database().task.create({ data: { ...data } })
}

export function findAll(filters: TaskFilters = {}): Promise<Task[]> {
  return database().task.findMany({
    where: filters,
    orderBy: [{ position: 'asc' }, { createdAt: 'asc' }]
  })
}

export function findById(id: string): Promise<Task | null> {
  return database().task.findUnique({ where: { id } })
}

export function update(id: string, data: Partial<TaskData>): Promise<Task> {
  return database().task.update({ where: { id }, data: { ...data } })
}

export function remove(id: string): Promise<Task> {
  return database().task.delete({ where: { id } })
}

export async function moveTree(
  rootId: string,
  workspaceId: string,
  position: number
): Promise<void> {
  await database().task.update({ where: { id: rootId }, data: { workspaceId, position } })
  await database().task.updateMany({ where: { parentTaskId: rootId }, data: { workspaceId } })
}

import { ApiError } from '../shared/apiError'
import { tr } from '../shared/i18n'

export function findPending(workspaceId: string): Promise<Task[]> {
  return database().task.findMany({
    where: { workspaceId, status: { isCompleted: false, isCancelled: false } },
    orderBy: { position: 'asc' }
  })
}

export async function markAsDone(id: string): Promise<Task> {
  const status = await database().taskStatus.findFirst({ where: { isCompleted: true } })
  if (!status) throw new ApiError(409, 'INVALID_STATE', tr('taskModel.naoHaStatusDeConclusao'))
  return update(id, { statusName: status.name, completedAt: new Date() })
}

export async function markAsPending(id: string): Promise<Task> {
  const status = await database().taskStatus.findFirst({ where: { isInitial: true } })
  if (!status) throw new ApiError(409, 'INVALID_STATE', tr('taskModel.naoHaStatusInicial'))
  return update(id, { statusName: status.name, completedAt: null })
}

export async function replaceStatus(
  previous: string,
  next: string,
  completed: boolean
): Promise<void> {
  await database().task.updateMany({
    where: { statusName: previous },
    data: { statusName: next, completedAt: completed ? new Date() : null }
  })
}

export async function removeAll(): Promise<number> {
  return (await database().task.deleteMany()).count
}
