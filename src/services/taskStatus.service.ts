import * as model from '../models/taskStatus.model'
import type { TaskStatus } from '../models/taskStatus.model'
import * as tasks from '../models/task.model'
import { atomic } from '../models/database'
import type { TaskStatusData } from '../shared/api'
import { requireRecord } from '../shared/apiError'
import { MAX_TASK_STATUSES, MIN_TASK_STATUSES } from '../shared/config'
import { conflict, rule, uniqueName } from './rules'

const roles = ['isInitial', 'isCompleted', 'isCancelled'] as const
export function findAll(filters: Parameters<typeof model.findAll>[0] = {}): Promise<TaskStatus[]> {
  return model.findAll(filters)
}
export async function findById(id: string): Promise<TaskStatus> {
  return requireRecord(await model.findById(id))
}
async function prepare(data: TaskStatusData, previous?: TaskStatus): Promise<void> {
  const all = await model.findAll()
  uniqueName(all, data.name, previous?.name)
  rule(roles.filter((role) => data[role]).length <= 1, 'Um status só pode ter uma função especial.')
  if (!previous && MAX_TASK_STATUSES > 0 && all.length >= MAX_TASK_STATUSES)
    conflict('Limite de status atingido.')
  for (const role of roles) {
    if (previous?.[role] && !data[role])
      conflict('Defina outro status para essa função antes de removê-la.')
    if (data[role]) {
      const except = previous?.name ?? data.name
      await model.clearRole(role, except)
      if (role === 'isCompleted') {
        for (const status of all.filter((item) => item.isCompleted && item.name !== except)) {
          await tasks.replaceStatus(status.name, status.name, false)
        }
      }
    }
  }
}
export function create(data: TaskStatusData): Promise<TaskStatus> {
  return atomic(async () => {
    const input = { ...data, position: data.position ?? (await model.findAll()).length }
    await prepare(input)
    return model.create(input)
  })
}
export function update(id: string, data: Partial<TaskStatusData>): Promise<TaskStatus> {
  return atomic(async () => {
    const current = await findById(id)
    const input = { ...current, ...data }
    await prepare(input, current)
    const result = await model.update(id, data)
    if (result.isCompleted !== current.isCompleted)
      await tasks.replaceStatus(result.name, result.name, result.isCompleted)
    return result
  })
}
export function remove(id: string, replacement?: string): Promise<TaskStatus> {
  return atomic(async () => {
    const current = await findById(id)
    if (roles.some((role) => current[role]))
      conflict('Não é possível excluir um status com função especial.')
    if ((await model.findAll()).length <= MIN_TASK_STATUSES)
      conflict('Número mínimo de status atingido.')
    if ((await tasks.findAll({ statusName: id })).length) {
      if (!replacement || replacement === id)
        conflict('Informe outro status para receber as tarefas.')
      const next = await findById(replacement)
      await tasks.replaceStatus(id, next.name, next.isCompleted)
    }
    return model.remove(id)
  })
}
