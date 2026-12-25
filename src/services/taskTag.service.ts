import * as model from '../models/taskTag.model'
import type { TaskTag } from '../models/taskTag.model'
import * as tasks from '../models/task.model'
import * as tags from '../models/tag.model'
import { atomic } from '../models/database'
import type { TaskTagData, TaskTagId } from '../shared/api'
import { requireRecord } from '../shared/apiError'
import { MAX_TAGS_PER_TASK } from '../shared/config'
import { conflict } from './rules'
import { tr } from '../shared/i18n'

export function findAll(filters: Parameters<typeof model.findAll>[0] = {}): Promise<TaskTag[]> {
  return model.findAll(filters)
}
export async function findById(id: TaskTagId): Promise<TaskTag> {
  return requireRecord(await model.findById(id))
}
async function check(data: TaskTagData, previous?: TaskTagId): Promise<void> {
  requireRecord(await tasks.findById(data.taskId))
  requireRecord(await tags.findById(data.tagId))
  const count = await model.count(data.taskId)
  if (
    MAX_TAGS_PER_TASK > 0 &&
    count - Number(previous?.taskId === data.taskId) >= MAX_TAGS_PER_TASK
  )
    conflict(tr('taskTagService.limiteDeTagsPorTarefa'))
}
export function create(data: TaskTagData): Promise<TaskTag> {
  return atomic(async () => {
    await check(data)
    return model.create(data)
  })
}
export function update(id: TaskTagId, data: Partial<TaskTagData>): Promise<TaskTag> {
  return atomic(async () => {
    const current = await findById(id)
    await check({ ...current, ...data }, id)
    return model.update(id, data)
  })
}
export function remove(id: TaskTagId): Promise<TaskTag> {
  return atomic(async () => {
    await findById(id)
    return model.remove(id)
  })
}
