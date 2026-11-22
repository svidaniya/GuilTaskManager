import { app } from 'electron'
import { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync, rmSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { deleteAllTasks, getDatabase, selectDatabase } from './database'
import type { Profile } from '../shared/profile'

let active: Profile | null = null
let session = 0
export function getProfileSession(): number {
  return session
}
const root = (): string => join(app.getPath('userData'), 'data')
export function getProfileDatabasePath(id: string): string {
  const profile = listProfiles().find((item) => item.id === id)
  if (!profile) throw new Error('Perfil não encontrado.')
  return join(root(), profile.legacy ? 'guil.sqlite' : `profile-${profile.id}.sqlite`)
}
export function deleteAllProfileTasks(id: string): number {
  const profile = listProfiles().find((item) => item.id === id)
  if (!profile) throw new Error('Perfil nÃ£o encontrado.')
  if (active) {
    if (active.id !== id) throw new Error('Saia do perfil ativo antes de limpar as tarefas.')
    return deleteAllTasks()
  }
  const path = getProfileDatabasePath(id)
  if (!existsSync(path)) return 0
  const database = new DatabaseSync(path)
  try {
    database.exec('PRAGMA foreign_keys = ON; BEGIN IMMEDIATE;')
    const { count } = database.prepare('SELECT COUNT(*) AS count FROM tasks').get() as {
      count: number
    }
    database.prepare('DELETE FROM tasks').run()
    database.exec('COMMIT;')
    return count
  } catch (error) {
    database.exec('ROLLBACK;')
    throw error
  } finally {
    database.close()
  }
}
function writeProfiles(profiles: Profile[]): void {
  mkdirSync(root(), { recursive: true })
  writeFileSync(join(root(), 'profiles.json.tmp'), JSON.stringify(profiles), 'utf8')
  renameSync(join(root(), 'profiles.json.tmp'), join(root(), 'profiles.json'))
}
export function listProfiles(): Profile[] {
  const path = join(root(), 'profiles.json')
  if (!existsSync(path)) return []
  const profiles = JSON.parse(readFileSync(path, 'utf8')) as Profile[]
  if (
    !Array.isArray(profiles) ||
    profiles.some(
      (p) =>
        !p ||
        !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(p.id) ||
        typeof p.name !== 'string' ||
        !p.name.trim() ||
        p.name.length > 40 ||
        (p.avatar !== null &&
          (typeof p.avatar !== 'string' ||
            !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(p.avatar))) ||
        (p.legacy !== undefined && typeof p.legacy !== 'boolean')
    ) ||
    new Set(profiles.map((p) => p.id)).size !== profiles.length
  )
    throw new Error('O cadastro de perfis está corrompido.')
  return profiles
}
export function saveProfile(input: { name: string; avatar: string | null }, id?: string): Profile {
  if (
    !input ||
    typeof input.name !== 'string' ||
    !input.name.trim() ||
    input.name.trim().length > 40
  )
    throw new Error('Informe um nome com até 40 caracteres.')
  if (
    input.avatar !== null &&
    (typeof input.avatar !== 'string' ||
      input.avatar.length > 3_000_000 ||
      !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(input.avatar))
  )
    throw new Error('Escolha uma foto PNG, JPEG ou WebP de até 2 MB.')
  const profiles = listProfiles()
  const previous = id ? profiles.find((p) => p.id === id) : undefined
  if (id && !previous) throw new Error('Perfil não encontrado.')
  const profile: Profile = {
    id: previous?.id ?? randomUUID(),
    name: input.name.trim(),
    avatar: input.avatar,
    legacy: previous?.legacy ?? (profiles.length === 0 && existsSync(join(root(), 'guil.sqlite')))
  }
  if (previous) profiles[profiles.indexOf(previous)] = profile
  else profiles.push(profile)
  writeProfiles(profiles)
  return profile
}
export function deleteProfile(id: string): void {
  const profiles = listProfiles()
  const profile = profiles.find((item) => item.id === id)
  if (!profile) throw new Error('Perfil não encontrado.')
  if (active?.id === id) leaveProfile()
  const directory = resolve(root())
  const staging = resolve(directory, `.deleted-profile-${profile.id}`)
  if (dirname(staging) !== directory) throw new Error('Caminho de perfil inválido.')
  mkdirSync(staging)
  const database = join(directory, profile.legacy ? 'guil.sqlite' : `profile-${profile.id}.sqlite`)
  const paths = [
    database,
    `${database}-wal`,
    `${database}-shm`,
    join(directory, 'recovery', profile.id),
    join(directory, 'credentials', `${profile.id}.json`)
  ]
  const moved: { source: string; target: string }[] = []
  try {
    for (const [index, source] of paths.entries()) {
      if (!existsSync(source)) continue
      const target = join(staging, String(index))
      renameSync(source, target)
      moved.push({ source, target })
    }
    writeProfiles(profiles.filter((item) => item.id !== id))
  } catch (error) {
    for (const { source, target } of moved.reverse()) renameSync(target, source)
    rmSync(staging, { recursive: true })
    throw error
  }
  rmSync(staging, { recursive: true })
}
export function activateProfile(id: string): Profile {
  const profile = listProfiles().find((p) => p.id === id)
  if (!profile) throw new Error('Perfil não encontrado.')
  if (active && active.id !== id) leaveProfile()
  selectDatabase(getProfileDatabasePath(profile.id))
  getDatabase()
  active = profile
  session++
  return profile
}
export function requireProfile(): Profile {
  if (!active) throw new Error('Selecione um perfil para continuar.')
  return active
}
export function leaveProfile(): void {
  requireProfile()
  session++
  getDatabase()
    .prepare(
      "UPDATE time_entries SET ended_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE ended_at IS NULL"
    )
    .run()
  selectDatabase(null)
  active = null
}
