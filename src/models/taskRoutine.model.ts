import { database } from './database'
import type { TaskRoutine } from '../prisma/generated/client'
import type { TaskRoutineData } from '../shared/api'
export type { TaskRoutine } from '../prisma/generated/client'
import { jsonInput } from './json'

export function create(
  data: TaskRoutineData & { workspaceId: string },
  id?: string
): Promise<TaskRoutine> {
  const { items, pausedItemStates, ...rest } = data
  return database().taskRoutine.create({
    data: {
      id,
      ...rest,
      items: jsonInput(items ?? []),
      pausedItemStates: jsonInput(pausedItemStates ?? {})
    }
  })
}

export function findAll(filters: { name?: string } = {}): Promise<TaskRoutine[]> {
  return database().taskRoutine.findMany({ where: filters, orderBy: { updatedAt: 'desc' } })
}

export function findById(id: string): Promise<TaskRoutine | null> {
  return database().taskRoutine.findUnique({ where: { id } })
}

export function update(
  id: string,
  data: Partial<TaskRoutineData> & { workspaceId?: string }
): Promise<TaskRoutine> {
  const { items, pausedItemStates, workspaceId, ...rest } = data
  return database().taskRoutine.update({
    where: { id },
    data: {
      ...rest,
      ...(workspaceId !== undefined ? { workspaceId } : {}),
      ...(items !== undefined ? { items: jsonInput(items) } : {}),
      ...(pausedItemStates !== undefined ? { pausedItemStates: jsonInput(pausedItemStates) } : {})
    }
  })
}

export function remove(id: string): Promise<TaskRoutine> {
  return database().taskRoutine.delete({ where: { id } })
}

import type { RoutineItem } from '../shared/task'

export async function removeTag(tagId: string): Promise<void> {
  for (const routine of await findAll()) {
    const items = routine.items as unknown as RoutineItem[]
    if (items.some((item) => item.content.tagIds.includes(tagId))) {
      await update(routine.id, {
        items: items.map((item) => ({
          ...item,
          content: { ...item.content, tagIds: item.content.tagIds.filter((id) => id !== tagId) }
        }))
      })
    }
  }
}
