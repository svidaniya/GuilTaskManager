import type { Request, Response } from 'express'
import * as service from '../services/taskStatus.service'
import type { TaskStatusData } from '../shared/api'
import * as v from './validation'

const fields = {
  name: v.text(40),
  color: v.color,
  position: v.integer(),
  isInitial: v.boolean,
  isCompleted: v.boolean,
  isCancelled: v.boolean
}

export async function findAll(request: Request, response: Response): Promise<void> {
  response.json({ data: await service.findAll(v.query(request, { name: v.text(40) })) })
}

export async function findById(request: Request, response: Response): Promise<void> {
  response.json({ data: await service.findById(v.param(request, 'id', v.text(40))) })
}

export async function create(request: Request, response: Response): Promise<void> {
  const data = v.body<TaskStatusData>(request.body, fields, ['name', 'color'])
  response.status(201).json({ data: await service.create(data) })
}

export async function update(request: Request, response: Response): Promise<void> {
  const data = v.body<Partial<TaskStatusData>>(request.body, fields)
  response.json({ data: await service.update(v.param(request, 'id', v.text(40)), data) })
}

export async function remove(request: Request, response: Response): Promise<void> {
  response.json({
    data: await service.remove(
      v.param(request, 'id', v.text(40)),
      v.query<{ replacement?: string }>(request, { replacement: v.text(40) }).replacement
    )
  })
}

export async function reset(_request: Request, response: Response): Promise<void> {
  response.json({ data: await service.reset() })
}
