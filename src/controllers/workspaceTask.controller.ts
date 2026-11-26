import type { Request, Response } from 'express'
import * as service from '../services/workspaceTask.service'
import * as tasks from '../services/task.service'
import type { TaskInput } from '../shared/api'
import { taskPriorities } from '../shared/task'
import { tagIds } from './taskTemplate.validation'
import * as v from './validation'

const fields = {
  title: v.text(500),
  statusName: v.text(40),
  description: v.text(10000, true),
  position: v.integer(),
  startAt: v.nullable(v.date),
  dueAt: v.nullable(v.date),
  estimatedSeconds: v.nullable(v.integer()),
  priority: v.nullable(v.choice(taskPriorities)),
  parentTaskId: v.nullable(v.uuid),
  completeWhenSubtasksComplete: v.boolean,
  tagIds
}
export async function findAll(_request: Request, response: Response): Promise<void> {
  response.json({ data: await service.findAll() })
}
export async function findById(request: Request, response: Response): Promise<void> {
  response.json({ data: await service.findById(v.param(request)) })
}
export async function create(request: Request, response: Response): Promise<void> {
  response
    .status(201)
    .json({ data: await service.create(v.body<TaskInput>(request.body, fields, ['title'])) })
}
export async function update(request: Request, response: Response): Promise<void> {
  response.json({ data: await service.update(v.param(request), v.body(request.body, fields)) })
}
export async function done(request: Request, response: Response): Promise<void> {
  const id = v.param(request)
  await tasks.markAsDone(id)
  response.json({ data: await service.findById(id) })
}
export async function pending(request: Request, response: Response): Promise<void> {
  const id = v.param(request)
  await tasks.markAsPending(id)
  response.json({ data: await service.findById(id) })
}
