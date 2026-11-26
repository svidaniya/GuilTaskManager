import * as model from '../models/routineExecution.model'
import type { RoutineExecution } from '../models/routineExecution.model'
import * as routines from '../models/taskRoutine.model'
import * as tasks from '../models/task.model'
import { atomic } from '../models/database'
import type { RoutineExecutionData, RoutineExecutionId } from '../shared/api'
import type { RoutineItem } from '../shared/task'
import { requireRecord } from '../shared/apiError'
import { rule } from './rules'

export function findAll(
  filters: Parameters<typeof model.findAll>[0] = {}
): Promise<RoutineExecution[]> {
  return model.findAll(filters)
}
export async function findById(id: RoutineExecutionId): Promise<RoutineExecution> {
  return requireRecord(await model.findById(id))
}
async function check(data: RoutineExecutionData): Promise<void> {
  rule(
    (await routines.findAll()).some((routine) =>
      (routine.items as unknown as RoutineItem[]).some((item) => item.id === data.itemId)
    ),
    'Item de rotina não encontrado.'
  )
  if (data.taskId) requireRecord(await tasks.findById(data.taskId))
  rule(
    !data.completedAt || (!data.error && data.taskId),
    'Uma execução concluída deve apontar para uma tarefa e não pode conter erro.'
  )
}
export function create(data: RoutineExecutionData): Promise<RoutineExecution> {
  return atomic(async () => {
    await check(data)
    return model.create(data)
  })
}
export function update(
  id: RoutineExecutionId,
  data: Partial<RoutineExecutionData>
): Promise<RoutineExecution> {
  return atomic(async () => {
    const current = await findById(id)
    await check({ ...current, ...data })
    return model.update(id, data)
  })
}
export async function remove(id: RoutineExecutionId): Promise<RoutineExecution> {
  await findById(id)
  return model.remove(id)
}
