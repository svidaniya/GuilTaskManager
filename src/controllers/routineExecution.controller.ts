import type { Request, Response } from 'express'
import * as service from '../services/routineExecution.service'
import type { RoutineExecutionData } from '../shared/api'
import * as v from './validation'

const fields = {
  itemId: v.uuid,
  occurrenceAt: v.date,
  taskId: v.nullable(v.uuid),
  error: v.nullable(v.text(10000, true)),
  completedAt: v.nullable(v.date)
}

export async function findAll(request: Request, response: Response): Promise<void> {
  response.json({
    data: await service.findAll(v.query(request, { itemId: v.uuid, taskId: v.uuid }))
  })
}

export async function findById(request: Request, response: Response): Promise<void> {
  response.json({
    data: await service.findById({
      itemId: v.param(request, 'itemId'),
      occurrenceAt: v.date(request.params.occurrenceAt)
    })
  })
}

export async function create(request: Request, response: Response): Promise<void> {
  const data = v.body<RoutineExecutionData>(request.body, fields, ['itemId', 'occurrenceAt'])
  response.status(201).json({ data: await service.create(data) })
}

export async function update(request: Request, response: Response): Promise<void> {
  const data = v.body<Partial<RoutineExecutionData>>(request.body, fields)
  response.json({
    data: await service.update(
      { itemId: v.param(request, 'itemId'), occurrenceAt: v.date(request.params.occurrenceAt) },
      data
    )
  })
}

export async function remove(request: Request, response: Response): Promise<void> {
  response.json({
    data: await service.remove({
      itemId: v.param(request, 'itemId'),
      occurrenceAt: v.date(request.params.occurrenceAt)
    })
  })
}
