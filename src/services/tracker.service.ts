import * as sessions from '../models/timeEntry.model'
import * as adjustments from '../models/timeAdjustment.model'
import * as tasks from '../models/task.model'
import { atomic } from '../models/database'
import { ApiError, requireRecord } from '../shared/apiError'
import type { TimeTrackerState } from '../shared/task'

export async function get(): Promise<TimeTrackerState> {
  const totals: Record<string, number> = {}
  const all = await sessions.findAll()
  for (const session of all)
    if (session.endedAt)
      totals[session.taskId] =
        (totals[session.taskId] ?? 0) +
        Math.round((session.endedAt.getTime() - session.startedAt.getTime()) / 1000)
  for (const adjustment of await adjustments.findAll())
    totals[adjustment.taskId] = (totals[adjustment.taskId] ?? 0) + adjustment.seconds
  const current = all.find((session) => session.endedAt === null)
  return {
    active: current ? { taskId: current.taskId, startedAt: current.startedAt.toISOString() } : null,
    totals
  }
}
export function start(taskId: string): Promise<TimeTrackerState> {
  return atomic(async () => {
    requireRecord(await tasks.findById(taskId))
    const now = new Date()
    for (const current of await sessions.findActive())
      await sessions.stopForTask(current.taskId, now)
    await sessions.create({ taskId, startedAt: now })
    return get()
  })
}
export function pause(taskId: string, endedAt = new Date()): Promise<TimeTrackerState> {
  return atomic(async () => {
    if (endedAt.getTime() > Date.now())
      throw new ApiError(
        400,
        'VALIDATION_ERROR',
        'Informe um término válido que não esteja no futuro.'
      )
    const current = (await sessions.findActive()).find((session) => session.taskId === taskId)
    if (current && endedAt <= current.startedAt)
      throw new ApiError(
        400,
        'VALIDATION_ERROR',
        'O término deve ser posterior ao início do rastreamento.'
      )
    await sessions.stopForTask(taskId, endedAt)
    return get()
  })
}
export function reset(taskId: string): Promise<TimeTrackerState> {
  return atomic(async () => {
    requireRecord(await tasks.findById(taskId))
    await sessions.removeForTask(taskId)
    await adjustments.removeForTask(taskId)
    return get()
  })
}
