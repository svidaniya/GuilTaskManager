import * as model from '../models/timeAdjustment.model'
import type { TimeAdjustment } from '../models/timeAdjustment.model'
import * as tasks from '../models/task.model'
import { atomic } from '../models/database'
import type { TimeAdjustmentData } from '../shared/api'
import { requireRecord } from '../shared/apiError'
import { rule } from './rules'
import { tr } from '../shared/i18n'

export function findAll(
  filters: Parameters<typeof model.findAll>[0] = {}
): Promise<TimeAdjustment[]> {
  return model.findAll(filters)
}
export async function findById(id: string): Promise<TimeAdjustment> {
  return requireRecord(await model.findById(id))
}
export function create(data: TimeAdjustmentData): Promise<TimeAdjustment> {
  return atomic(async () => {
    requireRecord(await tasks.findById(data.taskId))
    rule(data.seconds !== 0, tr('timeAdjustmentService.oAjusteDeveSerDiferente'))
    return model.create(data)
  })
}
export function update(id: string, data: Partial<TimeAdjustmentData>): Promise<TimeAdjustment> {
  return atomic(async () => {
    const current = await findById(id)
    requireRecord(await tasks.findById(data.taskId ?? current.taskId))
    rule(
      (data.seconds ?? current.seconds) !== 0,
      tr('timeAdjustmentService.oAjusteDeveSerDiferente')
    )
    return model.update(id, data)
  })
}
export async function remove(id: string): Promise<TimeAdjustment> {
  await findById(id)
  return model.remove(id)
}
