import { database } from './database'
import type { TimeEntry } from '../prisma/generated/client'
import type { TimeEntryData } from '../shared/api'
export type { TimeEntry } from '../prisma/generated/client'

export function create(data: TimeEntryData): Promise<TimeEntry> {
  return database().timeEntry.create({ data: { ...data } })
}

export function findAll(filters: { taskId?: string } = {}): Promise<TimeEntry[]> {
  return database().timeEntry.findMany({ where: filters, orderBy: { startedAt: 'desc' } })
}

export function findById(id: string): Promise<TimeEntry | null> {
  return database().timeEntry.findUnique({ where: { id } })
}

export function update(id: string, data: Partial<TimeEntryData>): Promise<TimeEntry> {
  return database().timeEntry.update({ where: { id }, data: { ...data } })
}

export function remove(id: string): Promise<TimeEntry> {
  return database().timeEntry.delete({ where: { id } })
}

export function findActive(): Promise<TimeEntry[]> {
  return database().timeEntry.findMany({ where: { endedAt: null } })
}

export async function stopForTask(taskId: string, at: Date): Promise<void> {
  await database().timeEntry.updateMany({ where: { taskId, endedAt: null }, data: { endedAt: at } })
}

export async function removeForTask(taskId: string): Promise<void> {
  await database().timeEntry.deleteMany({ where: { taskId } })
}
