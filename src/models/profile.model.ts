import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync, rmSync } from 'node:fs'
import { dirname } from 'node:path'
import { randomUUID } from 'node:crypto'
import {
  profileDatabasePath,
  profileRegistryPath,
  selectedProfilePath,
  type ApiConfig
} from '../config/api'
import type { Profile } from '../shared/profile'
import { tr } from '../shared/i18n'

let config: ApiConfig
export function configure(value: ApiConfig): void {
  config = value
}
export function databasePath(id: string): string {
  return profileDatabasePath(config, id)
}
export function findAll(): Profile[] {
  const path = profileRegistryPath(config)
  if (!existsSync(path)) return []
  const records = JSON.parse(readFileSync(path, 'utf8')) as Profile[]
  if (!Array.isArray(records)) throw new Error(tr('profileModel.oCadastroDePerfisEsta'))
  return records
}
export function findById(id: string): Profile | null {
  return findAll().find((item) => item.id === id) ?? null
}
function write(records: Profile[]): void {
  const path = profileRegistryPath(config)
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(`${path}.tmp`, JSON.stringify(records), 'utf8')
  renameSync(`${path}.tmp`, path)
}
export function create(data: { name: string; avatar: string | null }): Profile {
  const profile = { ...data, id: randomUUID() }
  write([...findAll(), profile])
  return profile
}
export function update(id: string, data: { name: string; avatar: string | null }): Profile {
  const profile = { ...data, id }
  write(findAll().map((item) => (item.id === id ? profile : item)))
  return profile
}
export function remove(id: string): void {
  const path = databasePath(id)
  if (selected()?.id === id) remember(null)
  const staged: string[] = []
  try {
    for (const file of [path, `${path}-wal`, `${path}-shm`]) {
      if (!existsSync(file)) continue
      renameSync(file, `${file}.deleted`)
      staged.push(file)
    }
    write(findAll().filter((profile) => profile.id !== id))
  } catch (error) {
    for (const file of staged.reverse()) renameSync(`${file}.deleted`, file)
    throw error
  }
  for (const file of staged) rmSync(`${file}.deleted`)
}

export function remember(id: string | null): void {
  const path = selectedProfilePath(config)
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(`${path}.tmp`, JSON.stringify(id), 'utf8')
  renameSync(`${path}.tmp`, path)
}
export function selected(): Profile | null {
  const path = selectedProfilePath(config)
  if (!existsSync(path)) return null
  const id = JSON.parse(readFileSync(path, 'utf8')) as unknown
  return typeof id === 'string' ? findById(id) : null
}
