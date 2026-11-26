import type { Request, Response } from 'express'
import * as service from '../services/tracker.service'
import * as v from './validation'

export async function get(_request: Request, response: Response): Promise<void> {
  response.json({ data: await service.get() })
}
export async function start(request: Request, response: Response): Promise<void> {
  response.json({ data: await service.start(v.param(request)) })
}
export async function pause(request: Request, response: Response): Promise<void> {
  const input = v.body<{ endedAt?: Date }>(request.body ?? {}, { endedAt: v.date })
  response.json({ data: await service.pause(v.param(request), input.endedAt) })
}
export async function reset(request: Request, response: Response): Promise<void> {
  response.json({ data: await service.reset(v.param(request)) })
}
