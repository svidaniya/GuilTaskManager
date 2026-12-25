import type { Request, Response } from 'express'
import * as boards from '../models/taskBoard.model'
import * as tasks from '../models/task.model'
import { ApiError } from '../shared/apiError'
import { emptyBoard, validateBoardContent } from '../shared/board'
import * as v from './validation'
import { tr } from '../shared/i18n'

async function existingTaskId(request: Request): Promise<string> {
  const id = v.param(request)
  if (!(await tasks.findById(id)))
    throw new ApiError(404, 'NOT_FOUND', tr('taskBoardController.tarefaNaoEncontrada'))
  return id
}

export async function findTaskIds(_request: Request, response: Response): Promise<void> {
  response.json({ data: await boards.findTaskIds() })
}

export async function find(request: Request, response: Response): Promise<void> {
  const board = await boards.findByTaskId(await existingTaskId(request))
  response.json({ data: board ? validateBoardContent(board.content) : emptyBoard() })
}

export async function save(request: Request, response: Response): Promise<void> {
  const taskId = await existingTaskId(request)
  const content = validateBoardContent(request.body)
  // Um mural vazio não precisa ocupar lugar no banco nem no pacote de sincronização.
  if (content.items.length) await boards.save(taskId, content)
  else await boards.remove(taskId)
  response.json({ data: content })
}
