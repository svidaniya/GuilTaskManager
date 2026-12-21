import { database } from './database'
import type { Workspace } from '../prisma/generated/client'
import { GENERAL_WORKSPACE_ID } from '../shared/workspace'
import { generalWorkspaceData } from './workspaceDefaults'

export type { Workspace }

export interface WorkspaceRecordInput {
  id?: string
  name: string
  icon: string
  description: string
  isDefault?: boolean
}

export function create(data: WorkspaceRecordInput): Promise<Workspace> {
  return database().workspace.create({ data })
}

export function findAll(): Promise<Workspace[]> {
  return database().workspace.findMany({
    orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }]
  })
}

export function findById(id: string): Promise<Workspace | null> {
  return database().workspace.findUnique({ where: { id } })
}

export function update(
  id: string,
  data: Partial<Pick<WorkspaceRecordInput, 'name' | 'icon' | 'description'>>
): Promise<Workspace> {
  return database().workspace.update({ where: { id }, data })
}

export function remove(id: string): Promise<Workspace> {
  return database().workspace.delete({ where: { id } })
}

export function countTasks(workspaceId: string): Promise<number> {
  return database().task.count({ where: { workspaceId } })
}

export function countRoutines(workspaceId: string): Promise<number> {
  return database().taskRoutine.count({ where: { workspaceId } })
}

export async function initializeDefaults(): Promise<void> {
  if (await findById(GENERAL_WORKSPACE_ID)) return
  await database().workspace.create({ data: generalWorkspaceData() })
}
