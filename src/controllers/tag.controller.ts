import type { Request, Response } from 'express'
import * as service from '../services/tag.service'
import type { TagData } from '../shared/api'
import * as v from './validation'

const fields = { name: v.text(40), color: v.color }

export async function findAll(request: Request, response: Response): Promise<void> {
  response.json({ data: await service.findAll(v.query(request, { name: v.text(40) })) })
}

export async function findById(request: Request, response: Response): Promise<void> {
  response.json({ data: await service.findById(v.param(request)) })
}

export async function create(request: Request, response: Response): Promise<void> {
  const data = v.body<TagData>(request.body, fields, ['name', 'color'])
  response.status(201).json({ data: await service.create(data) })
}

export async function update(request: Request, response: Response): Promise<void> {
  const data = v.body<Partial<TagData>>(request.body, fields)
  response.json({ data: await service.update(v.param(request), data) })
}

export async function remove(request: Request, response: Response): Promise<void> {
  response.json({ data: await service.remove(v.param(request)) })
}
