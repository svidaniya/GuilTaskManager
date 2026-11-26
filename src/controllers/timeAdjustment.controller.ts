import type { Request, Response } from 'express'
import * as service from '../services/timeAdjustment.service'
import type { TimeAdjustmentData } from '../shared/api'
import * as v from './validation'

const fields = { taskId: v.uuid, seconds: v.integer(-2147483648) }

export async function findAll(request: Request, response: Response): Promise<void> {
  response.json({ data: await service.findAll(v.query(request, { taskId: v.uuid })) })
}

export async function findById(request: Request, response: Response): Promise<void> {
  response.json({ data: await service.findById(v.param(request)) })
}

export async function create(request: Request, response: Response): Promise<void> {
  const data = v.body<TimeAdjustmentData>(request.body, fields, ['taskId', 'seconds'])
  response.status(201).json({ data: await service.create(data) })
}

export async function update(request: Request, response: Response): Promise<void> {
  const data = v.body<Partial<TimeAdjustmentData>>(request.body, fields)
  response.json({ data: await service.update(v.param(request), data) })
}

export async function remove(request: Request, response: Response): Promise<void> {
  response.json({ data: await service.remove(v.param(request)) })
}
