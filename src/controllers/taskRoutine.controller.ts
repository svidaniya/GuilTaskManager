import { MAX_ROUTINE_NAME_LENGTH, MAX_ROUTINE_DESCRIPTION_LENGTH } from '../shared/config'
import { routineStatuses } from '../shared/task'
import type { Request, Response } from 'express'
import * as service from '../services/taskRoutine.service'
import type { TaskRoutineData } from '../shared/api'
import * as v from './validation'
import { routineItems, pausedItemStates } from './taskTemplate.validation'

const fields = {
  workspaceId: v.workspaceId,
  name: v.text(MAX_ROUTINE_NAME_LENGTH),
  icon: v.nullable(v.text(100)),
  description: v.text(MAX_ROUTINE_DESCRIPTION_LENGTH, true),
  startsAt: v.date,
  endsAt: v.nullable(v.date),
  runImmediately: v.boolean,
  status: v.choice(routineStatuses),
  items: routineItems,
  pausedItemStates,
  setupPending: v.boolean
}

export async function findAll(request: Request, response: Response): Promise<void> {
  response.json({
    data: await service.findAll(v.query(request, { name: v.text(MAX_ROUTINE_NAME_LENGTH) }))
  })
}

export async function findById(request: Request, response: Response): Promise<void> {
  response.json({ data: await service.findById(v.param(request)) })
}

export async function create(request: Request, response: Response): Promise<void> {
  const data = v.body<TaskRoutineData>(request.body, fields, ['name', 'startsAt'])
  response.status(201).json({ data: await service.create(data) })
}

export async function update(request: Request, response: Response): Promise<void> {
  const data = v.body<Partial<TaskRoutineData>>(request.body, fields)
  response.json({ data: await service.update(v.param(request), data) })
}

export async function remove(request: Request, response: Response): Promise<void> {
  response.json({ data: await service.remove(v.param(request)) })
}

export async function save(request: Request, response: Response): Promise<void> {
  const { id, ...data } = v.body<TaskRoutineData & { id?: string }>(
    request.body,
    { ...fields, id: v.uuid },
    ['name', 'startsAt']
  )
  response.json({ data: await service.save(data, id) })
}
export async function setPaused(request: Request, response: Response): Promise<void> {
  const data = v.body<{ paused: boolean; itemId?: string }>(
    request.body,
    { paused: v.boolean, itemId: v.uuid },
    ['paused']
  )
  response.json({ data: await service.setPaused(v.param(request), data.paused, data.itemId) })
}
