import type { Request, Response } from 'express'
import * as service from '../services/profileSync.service'
import * as v from './validation'

export async function exportProfile(_request: Request, response: Response): Promise<void> {
  response.json({ data: await service.exportProfile() })
}

export async function importProfile(request: Request, response: Response): Promise<void> {
  if (!request.body || typeof request.body !== 'object' || Array.isArray(request.body))
    v.invalid('Envie o JSON do perfil no corpo da requisição.')
  response.json({ data: await service.applyProfileJson(request.body) })
}
