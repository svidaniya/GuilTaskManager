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

export async function findAll(request: Request, response: Response): Promise<void> {
  response.json({
    data: await service.findAll(
      v.query(request, {
        statusName: v.text(40),
        parentTaskId: (value: unknown) => (value === 'null' ? null : v.uuid(value)),
        priority: v.choice(taskPriorities)
      })
    )
  })
}

export async function findById(request: Request, response: Response): Promise<void> {
  response.json({ data: await service.findById(v.param(request)) })
}

export async function create(request: Request, response: Response): Promise<void> {
  const data = v.body<TaskInput>(request.body, fields, ['title'])
  response.status(201).json({ data: await service.create(data) })
}

export async function update(request: Request, response: Response): Promise<void> {
  const data = v.body<Partial<TaskInput>>(request.body, fields)
  response.json({ data: await service.update(v.param(request), data) })
}

export async function remove(request: Request, response: Response): Promise<void> {
  response.json({ data: await service.remove(v.param(request)) })
}

export async function findPending(_request: Request, response: Response): Promise<void> {
  response.json({ data: await service.findPending() })
}
export async function markAsDone(request: Request, response: Response): Promise<void> {
  response.json({ data: await service.markAsDone(v.param(request)) })
}
export async function markAsPending(request: Request, response: Response): Promise<void> {
  response.json({ data: await service.markAsPending(v.param(request)) })
}
