import { database } from './database'
import type { TimeAdjustment } from '../prisma/generated/client'
import type { TimeAdjustmentData } from '../shared/api'
export type { TimeAdjustment } from '../prisma/generated/client'

export function create(data: TimeAdjustmentData): Promise<TimeAdjustment> {
  return database().timeAdjustment.create({ data: { ...data } })
}

export function findAll(filters: { taskId?: string } = {}): Promise<TimeAdjustment[]> {
  return database().timeAdjustment.findMany({ where: filters, orderBy: { createdAt: 'desc' } })
}

export function findById(id: string): Promise<TimeAdjustment | null> {
  return database().timeAdjustment.findUnique({ where: { id } })
}

export function update(id: string, data: Partial<TimeAdjustmentData>): Promise<TimeAdjustment> {
  return database().timeAdjustment.update({ where: { id }, data: { ...data } })
}

export function remove(id: string): Promise<TimeAdjustment> {
  return database().timeAdjustment.delete({ where: { id } })
}

export async function removeForTask(taskId: string): Promise<void> {
  await database().timeAdjustment.deleteMany({ where: { taskId } })
}
