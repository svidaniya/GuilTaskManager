import { database } from './database'
import { jsonInput } from './json'
import type { TaskBoard } from '../prisma/generated/client'
import type { BoardContent } from '../shared/board'

export function findAll(): Promise<TaskBoard[]> {
  return database().taskBoard.findMany({ orderBy: { taskId: 'asc' } })
}

export async function findTaskIds(): Promise<string[]> {
  const boards = await database().taskBoard.findMany({ select: { taskId: true } })
  return boards.map((board) => board.taskId)
}

export function findByTaskId(taskId: string): Promise<TaskBoard | null> {
  return database().taskBoard.findUnique({ where: { taskId } })
}

export function save(taskId: string, content: BoardContent): Promise<TaskBoard> {
  const data = { content: jsonInput(content) }
  return database().taskBoard.upsert({
    where: { taskId },
    create: { taskId, ...data },
    update: data
  })
}

export async function remove(taskId: string): Promise<void> {
  await database().taskBoard.deleteMany({ where: { taskId } })
}
