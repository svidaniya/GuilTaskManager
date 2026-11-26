import type { Request, Response } from 'express'
import * as service from '../services/profile.service'
import * as v from './validation'

function input(value: unknown): { name: string; avatar: string | null } {
  return v.body(
    value,
    {
      name: v.text(40),
      avatar: (avatar) => {
        if (avatar === null) return null
        if (
          typeof avatar !== 'string' ||
          avatar.length > 3000000 ||
          !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(avatar)
        )
          v.invalid('Escolha uma foto PNG, JPEG ou WebP de até 2 MB.')
        return avatar
      }
    },
    ['name', 'avatar']
  )
}
export async function findAll(_request: Request, response: Response): Promise<void> {
  response.json({ data: service.findAll() })
}
export async function create(request: Request, response: Response): Promise<void> {
  response.status(201).json({ data: service.create(input(request.body)) })
}
export async function update(request: Request, response: Response): Promise<void> {
  response.json({ data: service.update(v.param(request), input(request.body)) })
}
export async function remove(request: Request, response: Response): Promise<void> {
  await service.remove(v.param(request))
  response.json({ data: true })
}
export async function activate(request: Request, response: Response): Promise<void> {
  response.json({ data: await service.activate(v.param(request)) })
}
export async function leave(_request: Request, response: Response): Promise<void> {
  await service.leave()
  response.json({ data: true })
}
export async function databasePath(request: Request, response: Response): Promise<void> {
  response.json({ data: service.databasePath(v.param(request)) })
}
export async function deleteAllTasks(request: Request, response: Response): Promise<void> {
  response.json({ data: await service.deleteAllTasks(v.param(request)) })
}

export async function selected(_request: Request, response: Response): Promise<void> {
  response.json({ data: service.selected() })
}
