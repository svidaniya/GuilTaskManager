import type { Request, Response } from 'express'
import * as service from '../services/appSetting.service'
import type { AppSettingData } from '../shared/api'
import * as v from './validation'

const fields = { key: v.text(200), value: v.json }

export async function findAll(request: Request, response: Response): Promise<void> {
  response.json({ data: await service.findAll(v.query(request, { key: v.text(200) })) })
}

export async function findById(request: Request, response: Response): Promise<void> {
  response.json({ data: await service.findById(v.param(request, 'id', v.text(200))) })
}

export async function create(request: Request, response: Response): Promise<void> {
  const data = v.body<AppSettingData>(request.body, fields, ['key', 'value'])
  response.status(201).json({ data: await service.create(data) })
}

export async function update(request: Request, response: Response): Promise<void> {
  const data = v.body<Partial<AppSettingData>>(request.body, fields)
  response.json({ data: await service.update(v.param(request, 'id', v.text(200)), data) })
}

export async function remove(request: Request, response: Response): Promise<void> {
  response.json({ data: await service.remove(v.param(request, 'id', v.text(200))) })
}

export async function setValue(request: Request, response: Response): Promise<void> {
  const data = v.body<{ value: import('../shared/api').JsonValue }>(
    request.body,
    { value: v.json },
    ['value']
  )
  response.json({ data: await service.setValue(v.param(request, 'id', v.text(200)), data.value) })
}
