import * as model from '../models/taskRoutine.model'
import type { TaskRoutine } from '../models/taskRoutine.model'
import * as executions from '../models/routineExecution.model'
import { atomic } from '../models/database'
import type { TaskRoutineData } from '../shared/api'
import type { RoutineItem } from '../shared/task'
import { requireRecord } from '../shared/apiError'
import { dateRange, rule } from './rules'
import { checkContent } from './taskTemplate.service'

export function findAll(filters: Parameters<typeof model.findAll>[0] = {}): Promise<TaskRoutine[]> {
  return model.findAll(filters)
}
export async function findById(id: string): Promise<TaskRoutine> {
  return requireRecord(await model.findById(id))
}
async function check(data: TaskRoutineData, id?: string): Promise<TaskRoutineData> {
  dateRange(data.startsAt, data.endsAt)
  const items = data.items ?? []
  const ids = new Set(items.map((item) => item.id))
  rule(ids.size === items.length, 'Não repita identificadores de itens.')
  rule(
    Object.keys(data.pausedItemStates ?? {}).every((id) => ids.has(id)),
    'Estado de pausa aponta para um item inexistente.'
  )
  for (const routine of await model.findAll()) {
    if (routine.id !== id)
      rule(
        !(routine.items as unknown as RoutineItem[]).some((item) => ids.has(item.id)),
        'O item já pertence a outra rotina.'
      )
  }
  for (const item of items) {
    await checkContent(item.content)
    rule(item.frequency !== 'recurring' || item.interval > 0, 'O intervalo deve ser positivo.')
    rule(
      item.unit !== 'weekdays' || item.frequency !== 'recurring' || item.weekdays.length > 0,
      'Selecione dias da semana.'
    )
  }
  const now = new Date()
  return {
    ...data,
    status:
      data.setupPending || data.status === 'paused'
        ? 'paused'
        : data.endsAt && data.endsAt < now
          ? 'ended'
          : data.startsAt > now
            ? 'waiting'
            : (data.status ?? 'active')
  }
}
export function create(data: TaskRoutineData): Promise<TaskRoutine> {
  return atomic(async () => model.create(await check(data)))
}
export function update(id: string, data: Partial<TaskRoutineData>): Promise<TaskRoutine> {
  return atomic(async () => {
    const current = await findById(id)
    const input = await check(
      {
        ...current,
        items: current.items as unknown as RoutineItem[],
        pausedItemStates:
          current.pausedItemStates as unknown as TaskRoutineData['pausedItemStates'],
        ...data
      },
      id
    )
    const kept = new Set(input.items?.map((item) => item.id))
    await executions.removeForItems(
      (current.items as unknown as RoutineItem[])
        .filter((item) => !kept.has(item.id))
        .map((item) => item.id)
    )
    return model.update(id, { ...data, status: input.status })
  })
}
export function remove(id: string): Promise<TaskRoutine> {
  return atomic(async () => {
    const current = await findById(id)
    await executions.removeForItems(
      (current.items as unknown as RoutineItem[]).map((item) => item.id)
    )
    return model.remove(id)
  })
}
