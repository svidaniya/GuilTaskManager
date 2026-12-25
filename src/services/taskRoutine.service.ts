import { normalizeItem, nextItemOccurrence } from './routineSchedule'
import { instantiate } from './taskTemplate.service'
import { activeProfileId } from './profileSession'
import { markChanged } from './autoBackup.service'
import { markChanged as markSyncChanged } from './sync.service'
import * as model from '../models/taskRoutine.model'
import type { TaskRoutine } from '../models/taskRoutine.model'
import * as executions from '../models/routineExecution.model'
import * as workspaces from '../models/workspace.model'
import { atomic } from '../models/database'
import type { TaskRoutineData } from '../shared/api'
import type { RoutineItem } from '../shared/task'
import { requireRecord } from '../shared/apiError'
import { dateRange, rule } from './rules'
import { checkContent } from './taskTemplate.service'
import { defaultWorkspaceId } from '../models/workspaceDefaults'
import { tr } from '../shared/i18n'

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
  rule(ids.size === items.length, tr('taskRoutineService.naoRepitaIdentificadoresDeItens'))
  data.pausedItemStates = Object.fromEntries(
    Object.entries(data.pausedItemStates ?? {}).filter(([id]) => ids.has(id))
  )
  for (const routine of await model.findAll()) {
    if (routine.id !== id)
      rule(
        !(routine.items as unknown as RoutineItem[]).some((item) => ids.has(item.id)),
        tr('taskRoutineService.oItemJaPertenceA')
      )
  }
  for (const item of items) {
    await checkContent(item.content)
    rule(
      item.frequency !== 'recurring' || item.interval > 0,
      tr('taskRoutineService.oIntervaloDeveSerPositivo')
    )
    rule(
      item.unit !== 'weekdays' || item.frequency !== 'recurring' || item.weekdays.length > 0,
      tr('taskRoutineService.selecioneDiasDaSemana')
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
function normalize(data: TaskRoutineData, old?: TaskRoutine): TaskRoutineData {
  const now = new Date()
  const startChanged = old && old.startsAt.getTime() !== data.startsAt.getTime()
  const oldItems = old?.items as unknown as RoutineItem[] | undefined
  const items = (data.items ?? []).map((item) =>
    normalizeItem(
      item,
      startChanged ? undefined : oldItems?.find((previous) => previous.id === item.id),
      old
        ? new Date(Math.max(now.getTime(), data.startsAt.getTime()))
        : new Date(data.startsAt.getTime() - 1)
    )
  )
  if (!old)
    for (const item of items) {
      if (data.runImmediately || item.frequency === 'once')
        item.nextRunAt = data.startsAt.toISOString()
      else if (item.unit === 'minutes' || item.unit === 'hours')
        item.nextRunAt = new Date(
          data.startsAt.getTime() + item.interval * (item.unit === 'hours' ? 3600000 : 60000)
        ).toISOString()
    }
  return {
    ...data,
    items,
    status: data.status === 'waiting' && data.startsAt <= now ? 'active' : data.status
  }
}
async function existingWorkspaceId(value: unknown): Promise<string> {
  rule(
    typeof value === 'string' && value.length > 0,
    tr('taskRoutineService.selecioneUmWorkspaceValido')
  )
  const workspace = await workspaces.findById(value)
  rule(workspace !== null, tr('taskRoutineService.oWorkspaceInformadoNaoExiste'))
  return value
}
export function create(data: TaskRoutineData, id?: string): Promise<TaskRoutine> {
  return atomic(async () => {
    const workspaceId = await existingWorkspaceId(
      data.workspaceId === undefined ? defaultWorkspaceId() : data.workspaceId
    )
    const input = await check(normalize(data))
    return model.create({ ...input, workspaceId }, id)
  })
}
export function update(id: string, data: Partial<TaskRoutineData>): Promise<TaskRoutine> {
  return atomic(async () => {
    const current = await findById(id)
    const workspaceId =
      Object.prototype.hasOwnProperty.call(data, 'workspaceId') && data.workspaceId !== undefined
        ? await existingWorkspaceId(data.workspaceId)
        : current.workspaceId
    const input = await check(
      normalize(
        {
          ...current,
          items: current.items as unknown as RoutineItem[],
          pausedItemStates:
            current.pausedItemStates as unknown as TaskRoutineData['pausedItemStates'],
          ...data,
          workspaceId
        },
        current
      ),
      id
    )
    const kept = new Set(input.items?.map((item) => item.id))
    await executions.removeForItems(
      (current.items as unknown as RoutineItem[])
        .filter((item) => !kept.has(item.id))
        .map((item) => item.id)
    )
    return model.update(id, {
      ...data,
      workspaceId,
      items: input.items,
      pausedItemStates: input.pausedItemStates,
      status: input.status
    })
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

export interface RoutineNotice {
  routineName: string
  taskTitles: string[]
  failures: string[]
}
let notify: ((notices: RoutineNotice[]) => void) | undefined
export function setNotifier(callback?: (notices: RoutineNotice[]) => void): void {
  notify = callback
}
function runtime(record: TaskRoutine): import('../shared/task').TaskRoutine {
  return {
    ...record,
    icon: record.icon ?? undefined,
    startsAt: record.startsAt.toISOString(),
    endsAt: record.endsAt?.toISOString() ?? null,
    items: record.items as unknown as RoutineItem[],
    pausedItemStates: record.pausedItemStates as unknown as Record<string, RoutineItem['status']>
  }
}
async function store(routine: import('../shared/task').TaskRoutine): Promise<TaskRoutine> {
  return model.update(routine.id, {
    status: routine.status,
    items: routine.items,
    pausedItemStates: routine.pausedItemStates ?? {}
  })
}
export async function save(data: TaskRoutineData, id?: string): Promise<TaskRoutine> {
  const record = id && (await model.findById(id)) ? await update(id!, data) : await create(data, id)
  await processDue()
  return findById(record.id)
}
export function setPaused(id: string, paused: boolean, itemId?: string): Promise<TaskRoutine> {
  return atomic(async () => {
    const routine = runtime(await findById(id))
    const now = new Date()
    if (routine.endsAt && new Date(routine.endsAt) <= now && routine.status === 'paused') {
      routine.status = 'ended'
      routine.items.forEach((item) => {
        item.status = 'ended'
        item.nextRunAt = null
      })
      return store(routine)
    }
    if (itemId) {
      const item = requireRecord(routine.items.find((entry) => entry.id === itemId) ?? null)
      if (paused) item.status = 'paused'
      else if (item.status === 'paused') {
        item.status = 'active'
        item.nextRunAt =
          item.frequency === 'once'
            ? new Date(now.getTime() + 60000).toISOString()
            : nextItemOccurrence(item, now)
      }
      if (item.status === 'active' && routine.status === 'paused')
        routine.status = new Date(routine.startsAt) > now ? 'waiting' : 'active'
      else if (
        routine.items.every((entry) => entry.status === 'paused' || entry.status === 'ended')
      )
        routine.status = 'paused'
    } else if (paused) {
      routine.pausedItemStates = Object.fromEntries(
        routine.items
          .filter((item) => item.status !== 'ended')
          .map((item) => [item.id, item.status])
      )
      routine.items.forEach((item) => {
        if (item.status !== 'ended') item.status = 'paused'
      })
      routine.status = 'paused'
    } else if (routine.status === 'paused') {
      routine.status = new Date(routine.startsAt) > now ? 'waiting' : 'active'
      routine.items.forEach((item) => {
        if (item.status !== 'paused') return
        item.status = routine.pausedItemStates?.[item.id] ?? 'active'
        if (item.status === 'active' || item.status === 'failed')
          item.nextRunAt =
            item.frequency === 'once'
              ? new Date(now.getTime() + 60000).toISOString()
              : nextItemOccurrence(item, now)
      })
      routine.pausedItemStates = {}
    }
    return store(routine)
  })
}
export async function processDue(now = new Date()): Promise<RoutineNotice[]> {
  if (!activeProfileId()) return []
  const results: RoutineNotice[] = []
  for (const record of await model.findAll()) {
    const routine = runtime(record)
    const start = new Date(routine.startsAt),
      end = routine.endsAt ? new Date(routine.endsAt) : null
    if (routine.status === 'paused') {
      if (end && end <= now) {
        routine.status = 'ended'
        routine.items.forEach((item) => {
          item.status = 'ended'
          item.nextRunAt = null
        })
        await store(routine)
      }
      continue
    }
    if (start > now) {
      routine.status = 'waiting'
      await store(routine)
      continue
    }
    const notice: RoutineNotice = { routineName: routine.name, taskTitles: [], failures: [] }
    for (const item of routine.items) {
      if (item.status === 'paused' || item.status === 'ended') continue
      const failed = (await executions.findAll({ itemId: item.id })).filter(
        (execution) => execution.error !== null
      )
      const pending = new Set(failed.map((execution) => execution.occurrenceAt.toISOString()))
      let occurrence = item.nextRunAt
        ? new Date(item.nextRunAt)
        : new Date(Math.max(start.getTime(), Date.parse(item.addedAt)))
      while (occurrence <= now && (!end || occurrence <= end)) {
        pending.add(occurrence.toISOString())
        if (item.frequency === 'once') break
        occurrence = new Date(nextItemOccurrence(item, occurrence)!)
      }
      for (const occurrenceAt of [...pending].sort()) {
        const at = new Date(occurrenceAt),
          key = { itemId: item.id, occurrenceAt: at }
        if (at > now || (end && at > end)) continue
        if ((await executions.findById(key))?.taskId) continue
        try {
          const created = await atomic(async () => {
            const task = await instantiate(item.content, record.workspaceId, at)
            const log = { taskId: task.id, error: null, completedAt: new Date() }
            if (await executions.findById(key)) await executions.update(key, log)
            else await executions.create({ ...key, ...log })
            return task
          })
          notice.taskTitles.push(created.title)
        } catch (error) {
          const message =
            error instanceof Error ? error.message : tr('taskRoutineService.falhaAoGerarATarefa')
          if (await executions.findById(key)) await executions.update(key, { error: message })
          else await executions.create({ ...key, error: message })
          notice.failures.push(`${item.content.title}: ${message}`)
        }
      }
      const unresolved = (await executions.findAll({ itemId: item.id })).filter(
        (execution) => execution.error !== null
      )
      if (
        item.frequency === 'once' &&
        [...pending].some((date) => Date.parse(date) <= now.getTime())
      ) {
        item.status = unresolved.length ? 'failed' : 'ended'
        item.nextRunAt = unresolved[0]?.occurrenceAt.toISOString() ?? null
      } else if (item.frequency === 'recurring' && item.status === 'active') {
        let next = item.nextRunAt
          ? new Date(item.nextRunAt)
          : new Date(Math.max(start.getTime(), Date.parse(item.addedAt)))
        while (next <= now) next = new Date(nextItemOccurrence(item, next)!)
        item.nextRunAt = next.toISOString()
      }
      if (unresolved.length && item.status !== 'ended') item.status = 'failed'
      else if (!unresolved.length && item.status === 'failed') item.status = 'active'
    }
    if (notice.taskTitles.length || notice.failures.length) results.push(notice)
    if (end && end <= now) {
      routine.items.forEach((item) => {
        if (item.status !== 'failed') {
          item.status = 'ended'
          item.nextRunAt = null
        }
      })
      routine.status = routine.items.some((item) => item.status === 'failed') ? 'failed' : 'ended'
    } else if (routine.items.every((item) => item.status === 'ended')) routine.status = 'ended'
    else if (routine.items.every((item) => item.status === 'paused' || item.status === 'ended'))
      routine.status = 'paused'
    else routine.status = notice.failures.length ? 'failed' : 'active'
    await store(routine)
  }
  if (results.length) {
    markChanged()
    markSyncChanged()
    notify?.(results)
  }
  return results
}
