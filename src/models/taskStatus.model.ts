import { database } from './database'
import type { TaskStatus } from '../prisma/generated/client'
import type { TaskStatusData } from '../shared/api'
export type { TaskStatus } from '../prisma/generated/client'

export function create(data: TaskStatusData): Promise<TaskStatus> {
  return database().taskStatus.create({ data: { ...data } })
}

export function findAll(filters: { name?: string } = {}): Promise<TaskStatus[]> {
  return database().taskStatus.findMany({ where: filters, orderBy: { position: 'asc' } })
}

export function findById(id: string): Promise<TaskStatus | null> {
  return database().taskStatus.findUnique({ where: { name: id } })
}

export function update(id: string, data: Partial<TaskStatusData>): Promise<TaskStatus> {
  return database().taskStatus.update({ where: { name: id }, data: { ...data } })
}

export function remove(id: string): Promise<TaskStatus> {
  return database().taskStatus.delete({ where: { name: id } })
}

import { DEFAULT_TASK_STATUSES } from '../shared/config'

export async function initializeDefaults(): Promise<void> {
  if ((await database().taskStatus.count()) === 0) {
    await database().taskStatus.createMany({ data: [...DEFAULT_TASK_STATUSES] })
  }
}

export async function clearRole(
  role: 'isInitial' | 'isCompleted' | 'isCancelled',
  except: string
): Promise<void> {
  await database().taskStatus.updateMany({
    where: { name: { not: except }, [role]: true },
    data: { [role]: false }
  })
}
