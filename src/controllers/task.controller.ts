import { MAX_TASK_TITLE_LENGTH, MAX_TASK_DESCRIPTION_LENGTH } from '../shared/config'
import type { Request, Response } from 'express'
import * as service from '../services/task.service'
import type { TaskInput } from '../shared/api'
import * as v from './validation'
import { taskPriorities } from '../shared/task'

const fields = {
  title: v.text(MAX_TASK_TITLE_LENGTH),
  statusName: v.text(40),
  description: v.text(MAX_TASK_DESCRIPTION_LENGTH, true),
  position: v.integer(),
  startAt: v.nullable(v.date),
  dueAt: v.nullable(v.date),
  estimatedSeconds: v.nullable(v.integer()),
  priority: v.nullable(v.choice(taskPriorities)),
  parentTaskId: v.nullable(v.uuid),
  completeWhenSubtasksComplete: v.boolean
}

export async function findForReminders(_request: Request, response: Response): Promise<void> {
  response.json({ data: await service.findForReminders() })
}

export async function findById(request: Request, response: Response): Promise<void> {
  response.json({ data: await service.findById(v.param(request)) })
}

export async function update(request: Request, response: Response): Promise<void> {
  const data = v.body<Partial<TaskInput>>(request.body, fields)
  response.json({ data: await service.update(v.param(request), data) })
}

export async function remove(request: Request, response: Response): Promise<void> {
  response.json({ data: await service.remove(v.param(request)) })
}

export async function findPending(request: Request, response: Response): Promise<void> {
  const query = v.query<{ workspaceId: string }>(request, { workspaceId: v.workspaceId })
  response.json({ data: await service.findPending(query.workspaceId) })
}
export async function markAsDone(request: Request, response: Response): Promise<void> {
  response.json({ data: await service.markAsDone(v.param(request)) })
}
export async function markAsPending(request: Request, response: Response): Promise<void> {
  response.json({ data: await service.markAsPending(v.param(request)) })
}
