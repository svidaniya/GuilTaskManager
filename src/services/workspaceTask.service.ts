import * as tasks from '../models/task.model'
import * as links from '../models/taskTag.model'
import * as tags from '../models/tag.model'
import * as statuses from '../models/taskStatus.model'
import * as service from './task.service'
import * as taskTags from './taskTag.service'
import { atomic } from '../models/database'
import { existingTags } from './rules'
import { requireRecord } from '../shared/apiError'
import type { TaskInput } from '../shared/api'
import type { Task } from '../shared/task'

export async function findAll(): Promise<Task[]> {
  const rows = await tasks.findAll()
  const assignments = await links.findAll()
  const allTags = await tags.findAll()
  const completed = new Set(
    (await statuses.findAll()).filter((status) => status.isCompleted).map((status) => status.name)
  )
  const convert = (row: (typeof rows)[number]): Task => {
    const children = rows.filter((child) => child.parentTaskId === row.id).map(convert)
    return {
      ...row,
      status: row.statusName,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      completedAt: row.completedAt?.toISOString() ?? null,
      startAt: row.startAt?.toISOString() ?? null,
      dueAt: row.dueAt?.toISOString() ?? null,
      tags: allTags.filter((tag) =>
        assignments.some((link) => link.taskId === row.id && link.tagId === tag.id)
      ),
      subtasks: children,
      subtaskProgress: {
        total: children.length,
        completed: children.filter((child) => completed.has(child.status)).length
      }
    }
  }
  return rows.filter((row) => row.parentTaskId === null).map(convert)
}
export async function findById(id: string): Promise<Task> {
  const all = await findAll()
  return requireRecord(
    all.flatMap((task) => [task, ...task.subtasks]).find((task) => task.id === id) ?? null
  )
}
export function create(data: TaskInput): Promise<Task> {
  return atomic(async () => {
    const record = await service.create(data)
    return findById(record.parentTaskId ?? record.id)
  })
}
export function update(
  id: string,
  input: Partial<TaskInput> & { tagIds?: string[] }
): Promise<Task> {
  return atomic(async () => {
    const { tagIds, ...data } = input
    const current = await service.findById(id)
    const start = data.startAt === undefined ? current.startAt : data.startAt
    const due = data.dueAt === undefined ? current.dueAt : data.dueAt
    if (start && due && start > due) {
      if (data.dueAt !== undefined && data.startAt === undefined) data.startAt = null
      else data.dueAt = null
    }
    if (tagIds !== undefined) {
      await existingTags(tagIds)
      for (const link of await links.findAll({ taskId: id })) await links.remove(link)
      for (const tagId of tagIds) await taskTags.create({ taskId: id, tagId })
    }
    await service.update(id, data)
    return findById(id)
  })
}
