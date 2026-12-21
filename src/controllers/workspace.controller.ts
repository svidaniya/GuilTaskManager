import type { Request, Response } from 'express'
import * as service from '../services/workspace.service'
import { MAX_WORKSPACE_DESCRIPTION_LENGTH, MAX_WORKSPACE_NAME_LENGTH } from '../shared/config'
import { GENERAL_WORKSPACE_ID, workspaceIcons, type WorkspaceInput } from '../shared/workspace'
import * as v from './validation'

const fields = {
  name: v.text(MAX_WORKSPACE_NAME_LENGTH),
  icon: v.choice(workspaceIcons),
  description: v.text(MAX_WORKSPACE_DESCRIPTION_LENGTH, true)
}

function workspaceParam(request: Request): string {
  if (request.params.id === GENERAL_WORKSPACE_ID) return GENERAL_WORKSPACE_ID
  return v.param(request)
}

export async function findAll(_request: Request, response: Response): Promise<void> {
  response.json({ data: await service.findAll() })
}

export async function create(request: Request, response: Response): Promise<void> {
  const data = v.body<WorkspaceInput>(request.body, fields, ['name', 'icon'])
  response.status(201).json({ data: await service.create(data) })
}

export async function update(request: Request, response: Response): Promise<void> {
  const data = v.body<Partial<WorkspaceInput>>(request.body, fields)
  response.json({ data: await service.update(workspaceParam(request), data) })
}

export async function remove(request: Request, response: Response): Promise<void> {
  response.json({ data: await service.remove(workspaceParam(request)) })
}

export async function setActive(request: Request, response: Response): Promise<void> {
  const data = v.body<{ workspaceId: string }>(request.body, { workspaceId: v.text(100) }, [
    'workspaceId'
  ])
  response.json({ data: await service.setActive(data.workspaceId) })
}
