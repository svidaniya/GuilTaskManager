import * as model from '../models/timeEntry.model'
import type { TimeEntry } from '../models/timeEntry.model'
import * as tasks from '../models/task.model'
import { atomic } from '../models/database'
import type { TimeEntryData } from '../shared/api'
import { requireRecord } from '../shared/apiError'
import { conflict, dateRange, rule } from './rules'

export function findAll(filters: Parameters<typeof model.findAll>[0] = {}): Promise<TimeEntry[]> {
  return model.findAll(filters)
}
export async function findById(id: string): Promise<TimeEntry> {
  return requireRecord(await model.findById(id))
}
async function check(data: TimeEntryData, id?: string): Promise<void> {
  requireRecord(await tasks.findById(data.taskId))
  const start = data.startedAt ?? new Date()
  const end = data.endedAt
  dateRange(start, end)
  rule(!end || end > start, 'A sessão deve ter duração positiva.')
  rule(
    start.getTime() <= Date.now() && (!end || end.getTime() <= Date.now()),
    'A sessão não pode estar no futuro.'
  )
  if ((await model.findActive()).some((entry) => entry.id !== id))
    conflict('Pause o cronômetro antes de alterar sessões.')
}
export function create(data: TimeEntryData): Promise<TimeEntry> {
  return atomic(async () => {
    await check(data)
    return model.create(data)
  })
}
export function update(id: string, data: Partial<TimeEntryData>): Promise<TimeEntry> {
  return atomic(async () => {
    const current = await findById(id)
    await check({ ...current, ...data }, id)
    return model.update(id, data)
  })
}
export function remove(id: string): Promise<TimeEntry> {
  return atomic(async () => {
    const current = await findById(id)
    if (!current.endedAt || (await model.findActive()).length)
      conflict('Pause o cronômetro antes de excluir sessões.')
    return model.remove(id)
  })
}
