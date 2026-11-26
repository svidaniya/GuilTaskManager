import { database } from './database'
import type { RoutineExecution } from '../prisma/generated/client'
import type { RoutineExecutionData, RoutineExecutionId } from '../shared/api'
export type { RoutineExecution } from '../prisma/generated/client'

export function create(data: RoutineExecutionData): Promise<RoutineExecution> {
  return database().routineExecution.create({ data: { ...data } })
}

export function findAll(
  filters: { taskId?: string; itemId?: string } = {}
): Promise<RoutineExecution[]> {
  return database().routineExecution.findMany({ where: filters, orderBy: { occurrenceAt: 'desc' } })
}

export function findById(id: RoutineExecutionId): Promise<RoutineExecution | null> {
  return database().routineExecution.findUnique({ where: { itemId_occurrenceAt: id } })
}

export function update(
  id: RoutineExecutionId,
  data: Partial<RoutineExecutionData>
): Promise<RoutineExecution> {
  return database().routineExecution.update({
    where: { itemId_occurrenceAt: id },
    data: { ...data }
  })
}

export function remove(id: RoutineExecutionId): Promise<RoutineExecution> {
  return database().routineExecution.delete({ where: { itemId_occurrenceAt: id } })
}

export async function removeForItems(itemIds: string[]): Promise<void> {
  await database().routineExecution.deleteMany({ where: { itemId: { in: itemIds } } })
}
