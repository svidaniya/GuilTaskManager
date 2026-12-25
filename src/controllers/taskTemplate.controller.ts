import { MAX_TEMPLATE_NAME_LENGTH } from '../shared/config'
import type { TaskTemplateContent } from '../shared/task'
import type { Request, Response } from 'express'
import * as service from '../services/taskTemplate.service'
import type { TaskTemplateData } from '../shared/api'
import * as v from './validation'
import { contentFields, requiredContentFields } from './taskTemplate.validation'

const fields = { name: v.text(MAX_TEMPLATE_NAME_LENGTH), ...contentFields }

export async function findAll(request: Request, response: Response): Promise<void> {
  response.json({
    data: await service.findAll(v.query(request, { name: v.text(MAX_TEMPLATE_NAME_LENGTH) }))
  })
}

export async function findById(request: Request, response: Response): Promise<void> {
  response.json({ data: await service.findById(v.param(request)) })
}

export async function create(request: Request, response: Response): Promise<void> {
  const data = v.body<TaskTemplateData>(request.body, fields, ['name', 'title'])
  response.status(201).json({ data: await service.create(data) })
}

export async function update(request: Request, response: Response): Promise<void> {
  const data = v.body<Partial<TaskTemplateData>>(request.body, fields)
  response.json({ data: await service.update(v.param(request), data) })
}

export async function remove(request: Request, response: Response): Promise<void> {
  response.json({ data: await service.remove(v.param(request)) })
}

export async function duplicate(request: Request, response: Response): Promise<void> {
  response.status(201).json({ data: await service.duplicate(v.param(request)) })
}
export async function instantiate(request: Request, response: Response): Promise<void> {
  const instantiateFields = { ...contentFields, workspaceId: v.workspaceId }
  const { workspaceId, ...content } = v.body<TaskTemplateContent & { workspaceId: string }>(
    request.body,
    instantiateFields,
    [...requiredContentFields, 'workspaceId']
  )
  response.status(201).json({ data: await service.instantiate(content, workspaceId) })
}
