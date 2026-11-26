import { database } from './database'
import type { TaskTag } from '../prisma/generated/client'
import type { TaskTagData, TaskTagId } from '../shared/api'
export type { TaskTag } from '../prisma/generated/client'

export function create(data: TaskTagData): Promise<TaskTag> {
  return database().taskTag.create({ data: { ...data } })
}

export function findAll(filters: { taskId?: string; tagId?: string } = {}): Promise<TaskTag[]> {
  return database().taskTag.findMany({
    where: filters,
    orderBy: [{ taskId: 'asc' }, { tagId: 'asc' }]
  })
}

export function findById(id: TaskTagId): Promise<TaskTag | null> {
  return database().taskTag.findUnique({ where: { taskId_tagId: id } })
}

export function update(id: TaskTagId, data: Partial<TaskTagData>): Promise<TaskTag> {
  return database().taskTag.update({ where: { taskId_tagId: id }, data: { ...data } })
}

export function remove(id: TaskTagId): Promise<TaskTag> {
  return database().taskTag.delete({ where: { taskId_tagId: id } })
}

export function count(taskId: string): Promise<number> {
  return database().taskTag.count({ where: { taskId } })
}
