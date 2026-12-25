import { database } from './database'
import type { TaskTemplate } from '../prisma/generated/client'
import type { TaskTemplateData } from '../shared/api'
export type { TaskTemplate } from '../prisma/generated/client'
import { jsonInput } from './json'

export function create(data: TaskTemplateData): Promise<TaskTemplate> {
  const { tagIds, subtasks, board, ...rest } = data
  return database().taskTemplate.create({
    data: {
      ...rest,
      tagIds: jsonInput(tagIds ?? []),
      subtasks: jsonInput(subtasks ?? []),
      ...(board?.items.length ? { board: jsonInput(board) } : {})
    }
  })
}

export function findAll(filters: { name?: string } = {}): Promise<TaskTemplate[]> {
  return database().taskTemplate.findMany({ where: filters, orderBy: { name: 'asc' } })
}

export function findById(id: string): Promise<TaskTemplate | null> {
  return database().taskTemplate.findUnique({ where: { id } })
}

export function update(id: string, data: Partial<TaskTemplateData>): Promise<TaskTemplate> {
  const { tagIds, subtasks, board, ...rest } = data
  return database().taskTemplate.update({
    where: { id },
    data: {
      ...rest,
      ...(tagIds !== undefined ? { tagIds: jsonInput(tagIds) } : {}),
      ...(subtasks !== undefined ? { subtasks: jsonInput(subtasks) } : {}),
      ...(board !== undefined ? { board: jsonInput(board?.items.length ? board : null) } : {})
    }
  })
}

export function remove(id: string): Promise<TaskTemplate> {
  return database().taskTemplate.delete({ where: { id } })
}

export async function removeTag(tagId: string): Promise<void> {
  for (const template of await findAll()) {
    const ids = template.tagIds as string[]
    if (ids.includes(tagId)) await update(template.id, { tagIds: ids.filter((id) => id !== tagId) })
  }
}
