import { processDue } from './taskRoutine.service'
import { mkdir } from 'node:fs/promises'
import { dirname } from 'node:path'
import type { ApiConfig } from '../config/api'
import * as model from '../models/profile.model'
import * as connection from '../models/connection'
import * as sessions from '../models/timeEntry.model'
import * as tasks from '../models/task.model'
import * as syncTokens from './syncToken.service'
import { deployMigrations } from '../models/migrations'
import { activeProfileId, selectProfile } from './profileSession'
import { ApiError, requireRecord } from '../shared/apiError'
import type { Profile } from '../shared/profile'
import { tr } from '../shared/i18n'

let config: ApiConfig
export function configure(value: ApiConfig): void {
  config = value
  model.configure(value)
  selectProfile(null)
}
export function findAll(): Profile[] {
  return model.findAll()
}
export function findById(id: string): Profile {
  return requireRecord(model.findById(id))
}
export function create(data: { name: string; avatar: string | null }): Profile {
  return model.create(data)
}
export function update(id: string, data: { name: string; avatar: string | null }): Profile {
  findById(id)
  return model.update(id, data)
}
export function databasePath(id: string): string | null {
  findById(id)
  return config.environment === 'development' ? model.databasePath(id) : null
}
async function open(path: string): Promise<void> {
  await connection.disconnectDatabase()
  await mkdir(dirname(path), { recursive: true })
  const databaseUrl = `file:${path.replaceAll('\\', '/')}`
  await connection.connectDatabase(databaseUrl)
  await deployMigrations({
    ...config,
    databasePath: path,
    databaseUrl,
    migrationEnvironment: { ...config.migrationEnvironment, GUIL_PRISMA_DATABASE_URL: databaseUrl }
  })
  await connection.initializeDatabase()
}
export async function leave(): Promise<void> {
  if (activeProfileId()) {
    for (const session of await sessions.findActive())
      await sessions.stopForTask(session.taskId, new Date())
  }
  selectProfile(null)
  await open(config.databasePath)
}
export async function activate(id: string): Promise<Profile> {
  const profile = findById(id)
  if (activeProfileId() === id) return profile
  if (activeProfileId()) {
    for (const session of await sessions.findActive())
      await sessions.stopForTask(session.taskId, new Date())
  }
  selectProfile(null)
  try {
    await open(model.databasePath(id))
    selectProfile(id)
    model.remember(id)
    await processDue()
    return profile
  } catch (error) {
    await open(config.databasePath)
    throw error
  }
}
export async function remove(id: string): Promise<void> {
  findById(id)
  if (activeProfileId() === id) await leave()
  await syncTokens.remove(id)
  model.remove(id)
}
export async function deleteAllTasks(id: string): Promise<number> {
  if (config.environment !== 'development')
    throw new ApiError(403, 'FORBIDDEN', tr('profileService.estaAcaoSoEstaDisponivel'))
  findById(id)
  const active = activeProfileId()
  if (active && active !== id)
    throw new ApiError(409, 'CONFLICT', tr('profileService.saiaDoPerfilAtivoAntes'))
  if (!active) await open(model.databasePath(id))
  try {
    return await tasks.removeAll()
  } finally {
    if (!active) await open(config.databasePath)
  }
}

export async function shutdown(): Promise<void> {
  if (activeProfileId())
    for (const session of await sessions.findActive())
      await sessions.stopForTask(session.taskId, new Date())
  selectProfile(null)
  await connection.disconnectDatabase()
}

export function selected(): Profile | null {
  return model.selected()
}
