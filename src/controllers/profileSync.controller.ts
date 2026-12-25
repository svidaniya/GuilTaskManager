import type { Request, Response } from 'express'
import * as service from '../services/profileSync.service'
import * as v from './validation'
import { tr } from '../shared/i18n'

export async function exportProfile(_request: Request, response: Response): Promise<void> {
  response.json({ data: await service.exportProfile() })
}

export async function importProfile(request: Request, response: Response): Promise<void> {
  if (!request.body || typeof request.body !== 'object' || Array.isArray(request.body))
    v.invalid(tr('profileSyncController.envieOJsonDoPerfil'))
  response.json({ data: await service.applyProfileJson(request.body) })
}
