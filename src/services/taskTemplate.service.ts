import * as model from '../models/taskTemplate.model'
import type { TaskTemplate } from '../models/taskTemplate.model'
import { atomic } from '../models/database'
import type { TaskTemplateData } from '../shared/api'
import { requireRecord } from '../shared/apiError'
import { existingTags, rule, uniqueName } from './rules'

export function findAll(
  filters: Parameters<typeof model.findAll>[0] = {}
): Promise<TaskTemplate[]> {
  return model.findAll(filters)
}
export async function findById(id: string): Promise<TaskTemplate> {
  return requireRecord(await model.findById(id))
}
export async function checkContent(data: Partial<TaskTemplateData>): Promise<void> {
  await existingTags(data.tagIds ?? [])
  const minutes = (prefix: 'start' | 'due'): number | null => {
    const mode = data[`${prefix}ScheduleMode`]
    const day = data[`${prefix}DayOffset`]
    if (!mode || day == null) return null
    if (mode === 'after') return day * 1440 + (data[`${prefix}ElapsedMinutes`] ?? 0)
    const [hour, minute] = (data[`${prefix}FixedTime`] ?? '09:00').split(':').map(Number)
    return day * 1440 + hour * 60 + minute
  }
  const start = minutes('start'),
    due = minutes('due')
  rule(
    start === null || due === null || due >= start,
    'O prazo do modelo deve ser posterior ao início.'
  )
}
export function create(data: TaskTemplateData): Promise<TaskTemplate> {
  return atomic(async () => {
    uniqueName(await model.findAll(), data.name)
    await checkContent(data)
    return model.create(data)
  })
}
export function update(id: string, data: Partial<TaskTemplateData>): Promise<TaskTemplate> {
  return atomic(async () => {
    const current = await findById(id)
    uniqueName(await model.findAll(), data.name ?? current.name, current.name)
    await checkContent({
      ...current,
      tagIds: current.tagIds as string[],
      subtasks: current.subtasks as { title: string }[],
      ...data
    })
    return model.update(id, data)
  })
}
export async function remove(id: string): Promise<TaskTemplate> {
  await findById(id)
  return model.remove(id)
}
