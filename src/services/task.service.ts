import * as model from '../models/task.model'
import type { Task } from '../models/task.model'
import * as statuses from '../models/taskStatus.model'
import * as workspaces from '../models/workspace.model'
import * as sessions from '../models/timeEntry.model'
import { atomic } from '../models/database'
import type { TaskInput, TaskFilters } from '../shared/api'
import type { ReminderTask } from '../shared/taskReminders'
import { requireRecord } from '../shared/apiError'
import { dateRange, rule } from './rules'

export function findAll(filters: TaskFilters = {}): Promise<Task[]> {
  return model.findAll(filters)
}
export async function findById(id: string): Promise<Task> {
  return requireRecord(await model.findById(id))
}
export function findPending(workspaceId: string): Promise<Task[]> {
  return model.findPending(workspaceId)
}
export async function findForReminders(): Promise<ReminderTask[]> {
  const [rows, allWorkspaces] = await Promise.all([model.findAll(), workspaces.findAll()])
  const names = new Map(allWorkspaces.map((workspace) => [workspace.id, workspace.name]))
  const convert = (row: (typeof rows)[number]): ReminderTask => ({
    id: row.id,
    workspaceId: row.workspaceId,
    workspaceName: names.get(row.workspaceId) ?? '',
    title: row.title,
    status: row.statusName,
    startAt: row.startAt?.toISOString() ?? null,
    dueAt: row.dueAt?.toISOString() ?? null,
    subtasks: rows.filter((child) => child.parentTaskId === row.id).map(convert)
  })
  return rows.filter((row) => row.parentTaskId === null).map(convert)
}
async function parentCheck(
  parentId?: string | null,
  workspaceId?: string,
  current?: Task
): Promise<void> {
  if (!parentId) return
  rule(parentId !== current?.id, 'Uma tarefa não pode ser sua própria subtarefa.')
  const parent = await findById(parentId)
  rule(parent.workspaceId === workspaceId, 'A subtarefa deve pertencer ao mesmo workspace do pai.')
  rule(parent.parentTaskId === null, 'Subtarefas não podem conter subtarefas.')
  if (current)
    rule(
      (await model.findAll({ parentTaskId: current.id })).length === 0,
      'Uma tarefa com subtarefas não pode se tornar subtarefa.'
    )
}
async function syncParent(parentId: string | null): Promise<void> {
  if (!parentId) return
  const parent = await findById(parentId)
  if (!parent.completeWhenSubtasksComplete) return
  const children = await model.findAll({ parentTaskId: parentId })
  const completed = (await statuses.findAll()).find((status) => status.isCompleted)
  if (
    children.length &&
    completed &&
    children.every((child) => child.statusName === completed.name)
  ) {
    await model.markAsDone(parentId)
    await sessions.stopForTask(parentId, new Date())
  }
}
export function create(data: TaskInput, workspaceId: string): Promise<Task> {
  return atomic(async () => {
    requireRecord(await workspaces.findById(workspaceId))
    await parentCheck(data.parentTaskId, workspaceId)
    dateRange(data.startAt, data.dueAt)
    const statusName =
      data.statusName ??
      requireRecord((await statuses.findAll()).find((status) => status.isInitial) ?? null).name
    const status = requireRecord(await statuses.findById(statusName))
    const parentTaskId = data.parentTaskId ?? null
    const siblings = await model.findAll({ workspaceId, parentTaskId })
    const result = await model.create({
      ...data,
      workspaceId,
      statusName,
      completedAt: status.isCompleted ? new Date() : null,
      position: data.position ?? Math.max(-1, ...siblings.map((task) => task.position)) + 1
    })
    await syncParent(result.parentTaskId)
    return result
  })
}
export function update(id: string, data: Partial<TaskInput>): Promise<Task> {
  return atomic(async () => {
    rule(
      !Object.prototype.hasOwnProperty.call(data, 'workspaceId'),
      'O workspace da tarefa não pode ser alterado.'
    )
    const current = await findById(id)
    const input = { ...current, ...data }
    await parentCheck(input.parentTaskId, current.workspaceId, current)
    dateRange(input.startAt, input.dueAt)
    const status = requireRecord(await statuses.findById(input.statusName))
    const result = await model.update(id, {
      ...data,
      completedAt: status.isCompleted ? (current.completedAt ?? new Date()) : null
    })
    if (status.isCompleted || status.isCancelled) await sessions.stopForTask(id, new Date())
    if (
      data.statusName !== undefined &&
      data.statusName !== current.statusName &&
      status.isCompleted
    )
      await syncParent(result.parentTaskId)
    return findById(id)
  })
}
export function move(id: string, workspaceId: string): Promise<void> {
  return atomic(async () => {
    const current = await findById(id)
    requireRecord(await workspaces.findById(workspaceId))
    rule(current.workspaceId !== workspaceId, 'A tarefa já está neste workspace.')
    rule(current.parentTaskId === null, 'Uma subtarefa não pode ser movida para outro workspace.')
    const siblings = await model.findAll({ workspaceId, parentTaskId: null })
    const position = Math.max(-1, ...siblings.map((task) => task.position)) + 1
    await model.moveTree(id, workspaceId, position)
  })
}

export function markAsDone(id: string): Promise<Task> {
  return atomic(async () => {
    const current = await findById(id)
    const result = await model.markAsDone(id)
    await sessions.stopForTask(id, new Date())
    await syncParent(current.parentTaskId)
    return result
  })
}
export function markAsPending(id: string): Promise<Task> {
  return atomic(async () => {
    await findById(id)
    return model.markAsPending(id)
  })
}
export function remove(id: string): Promise<Task> {
  return atomic(async () => {
    await findById(id)
    return model.remove(id)
  })
}
