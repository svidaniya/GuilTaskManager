import type { Request, Response } from 'express'
import * as service from '../services/sync.service'
import * as v from './validation'

export async function status(_request: Request, response: Response): Promise<void> {
  response.json({ data: await service.status() })
}

export async function testApi(request: Request, response: Response): Promise<void> {
  const { apiUrl } = v.body<{ apiUrl: string }>(request.body, { apiUrl: v.text(2048) }, ['apiUrl'])
  response.json({ data: await service.testApi(apiUrl) })
}

export async function createToken(_request: Request, response: Response): Promise<void> {
  response.status(201).json({ data: await service.createToken() })
}

export async function attachToken(request: Request, response: Response): Promise<void> {
  const { token } = v.body<{ token: string }>(request.body, { token: v.text(512) }, ['token'])
  response.json({ data: await service.attachToken(token) })
}

export async function detachToken(_request: Request, response: Response): Promise<void> {
  response.json({ data: await service.detachToken() })
}

export async function deleteRemoteToken(_request: Request, response: Response): Promise<void> {
  response.json({ data: await service.deleteRemoteToken() })
}

export async function revealToken(_request: Request, response: Response): Promise<void> {
  response.json({ data: await service.revealToken() })
}

export async function commit(_request: Request, response: Response): Promise<void> {
  response.json({ data: await service.commit() })
}

export async function previewPull(_request: Request, response: Response): Promise<void> {
  response.json({ data: await service.previewPull() })
}

export async function pull(_request: Request, response: Response): Promise<void> {
  response.json({ data: await service.pull() })
}
