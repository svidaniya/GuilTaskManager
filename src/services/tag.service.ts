import * as model from '../models/tag.model'
import type { Tag } from '../models/tag.model'
import * as templates from '../models/taskTemplate.model'
import * as routines from '../models/taskRoutine.model'
import { atomic } from '../models/database'
import type { TagData } from '../shared/api'
import { requireRecord } from '../shared/apiError'
import { MAX_TAGS } from '../shared/config'
import { conflict, uniqueName } from './rules'
import { tr } from '../shared/i18n'

export function findAll(filters: Parameters<typeof model.findAll>[0] = {}): Promise<Tag[]> {
  return model.findAll(filters)
}
export async function findById(id: string): Promise<Tag> {
  return requireRecord(await model.findById(id))
}
export function create(data: TagData): Promise<Tag> {
  return atomic(async () => {
    const all = await model.findAll()
    if (MAX_TAGS > 0 && all.length >= MAX_TAGS) conflict(tr('tagService.limiteDeTagsAtingido'))
    uniqueName(all, data.name)
    return model.create(data)
  })
}
export function update(id: string, data: Partial<TagData>): Promise<Tag> {
  return atomic(async () => {
    const current = await findById(id)
    uniqueName(await model.findAll(), data.name ?? current.name, current.name)
    return model.update(id, data)
  })
}
export function remove(id: string): Promise<Tag> {
  return atomic(async () => {
    await findById(id)
    await templates.removeTag(id)
    await routines.removeTag(id)
    return model.remove(id)
  })
}
