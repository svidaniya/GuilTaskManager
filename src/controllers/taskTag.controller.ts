import type { Request, Response } from 'express'
import * as service from '../services/taskTag.service'
import type { TaskTagData } from '../shared/api'
import * as v from './validation'

const fields = { taskId: v.uuid, tagId: v.uuid }

export async function findAll(request: Request, response: Response): Promise<void> {
  response.json({
    data: await service.findAll(v.query(request, { taskId: v.uuid, tagId: v.uuid }))
  })
}

export async function findById(request: Request, response: Response): Promise<void> {
  response.json({
    data: await service.findById({
      taskId: v.param(request, 'taskId'),
      tagId: v.param(request, 'tagId')
    })
  })
}

export async function create(request: Request, response: Response): Promise<void> {
  const data = v.body<TaskTagData>(request.body, fields, ['taskId', 'tagId'])
  response.status(201).json({ data: await service.create(data) })
}

export async function update(request: Request, response: Response): Promise<void> {
  const data = v.body<Partial<TaskTagData>>(request.body, fields)
  response.json({
    data: await service.update(
      { taskId: v.param(request, 'taskId'), tagId: v.param(request, 'tagId') },
      data
    )
  })
}

export async function remove(request: Request, response: Response): Promise<void> {
  response.json({
    data: await service.remove({
      taskId: v.param(request, 'taskId'),
      tagId: v.param(request, 'tagId')
    })
  })
}
