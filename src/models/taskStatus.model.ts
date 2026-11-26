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

export async function resetDefaults(): Promise<void> {
  const current = await findAll()
  for (const status of DEFAULT_TASK_STATUSES)
    await database().taskStatus.upsert({
      where: { name: status.name },
      create: status,
      update: status
    })
  const initial = DEFAULT_TASK_STATUSES.find((status) => status.isInitial)!.name
  const completed = DEFAULT_TASK_STATUSES.find((status) => status.isCompleted)!.name
  const cancelled = DEFAULT_TASK_STATUSES.find((status) => status.isCancelled)!.name
  const names = DEFAULT_TASK_STATUSES.map((status) => status.name)
  const tasks = await database().task.findMany()
  for (const task of tasks) {
    const old = current.find((status) => status.name === task.statusName)
    const statusName = old?.isCompleted
      ? completed
      : old?.isCancelled
        ? cancelled
        : old?.isInitial
          ? initial
          : names.includes(task.statusName)
            ? task.statusName
            : initial
    await database().task.update({
      where: { id: task.id },
      data: { statusName, completedAt: statusName === completed ? task.completedAt : null }
    })
  }
  await database().taskStatus.deleteMany({ where: { name: { notIn: names } } })
}
