import type { Request, Response } from 'express'
import * as service from '../services/autoBackup.service'
import { ApiError } from '../shared/apiError'
import * as v from './validation'
import { tr } from '../shared/i18n'

export async function status(_request: Request, response: Response): Promise<void> {
  response.json({ data: await service.status() })
}

export async function run(_request: Request, response: Response): Promise<void> {
  try {
    response.json({ data: await service.backupNow() })
  } catch (error) {
    throw new ApiError(
      500,
      'BACKUP_FAILED',
      tr('backupController.naoFoiPossivelGravarO', {
        v: error instanceof Error ? error.message : tr('backupController.erroDesconhecido')
      })
    )
  }
}

export async function history(_request: Request, response: Response): Promise<void> {
  response.json({ data: await service.history() })
}

export async function diff(request: Request, response: Response): Promise<void> {
  response.json({ data: await service.diff(v.param(request, 'id', v.text(200))) })
}

export async function restore(request: Request, response: Response): Promise<void> {
  response.json({ data: await service.restore(v.param(request, 'id', v.text(200))) })
}

export async function remove(request: Request, response: Response): Promise<void> {
  await service.remove(v.param(request, 'id', v.text(200)))
  response.json({ data: true })
}

export async function removeAll(_request: Request, response: Response): Promise<void> {
  await service.removeAll()
  response.json({ data: true })
}
