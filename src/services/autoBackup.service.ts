import { createHash } from 'node:crypto'
import { mkdir, readdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'
import { defaultBackupDirectory, type ApiConfig } from '../config/api'
import * as settingsModel from '../models/appSetting.model'
import * as profilesModel from '../models/profile.model'
import { ApiError } from '../shared/apiError'
import type { BackupDiff, BackupEntry, BackupResult, BackupStatus } from '../shared/backup'
import {
  autoBackupDurationMs,
  DEFAULT_AUTO_BACKUP,
  PREFERENCES_KEY,
  validatePreferences,
  type AutoBackupPreferences
} from '../shared/preferences'
import type { ProfileImportResult, ProfileJson } from '../shared/profileSync'
import { ACTIVE_WORKSPACE_SETTING_KEY } from '../shared/workspace'
import { applyProfileJson, buildProfileJson, previewProfileJson } from './profileSync.service'
import { activeProfileId } from './profileSession'
import { diffProfileJson, stripMetadataTimestamps } from './syncDiff'
import { profileEntities } from './profileEntities'
import { tr } from '../shared/i18n'

// Every function here must run inside `exclusive`, like any other database work.

const RETRY_AFTER_ERROR_MS = 60_000

interface State {
  profileId: string
  directory: string
  lastBackupAt: number | null
  /** Also advances when nothing changed, so the interval is not rechecked on every tick. */
  checkedAt: number | null
  lastHash: string | null
  changedAt: number | null
  failedAt: number | null
  lastError: string | null
}

let config: ApiConfig
let state: State | null = null
let onActivity: ((active: boolean) => void) | undefined

export function setActivityListener(listener?: (active: boolean) => void): void {
  onActivity = listener
}

export function configure(value: ApiConfig): void {
  config = value
  state = null
}

export function markChanged(): void {
  if (state && state.profileId === activeProfileId()) state.changedAt = Date.now()
}

async function readSettings(): Promise<AutoBackupPreferences> {
  const setting = await settingsModel.findById(PREFERENCES_KEY)
  return setting ? validatePreferences(setting.value).autoBackup : DEFAULT_AUTO_BACKUP
}

function directoryOf(settings: AutoBackupPreferences): string {
  return settings.directory ?? defaultBackupDirectory(config)
}

// Only real changes count. Background work rewrites timestamps and, with them, the order of
// some lists; user ordering lives in fields such as `position`, which are still compared.
export function contentHash(json: ProfileJson): string {
  const settings = { ...json.settings }
  delete settings[ACTIVE_WORKSPACE_SETTING_KEY]
  const rows = profileEntities.map((entity) =>
    stripMetadataTimestamps(
      [...(json[entity.key] as unknown[])].sort((a, b) =>
        entity.diffId(a).localeCompare(entity.diffId(b))
      )
    )
  )
  const content = [json.formatVersion, json.profile, settings, rows]
  return createHash('sha256').update(JSON.stringify(content)).digest('hex')
}

function fileSuffix(profileId: string): string {
  return `-${profileId.slice(0, 8)}.json`
}

// Only names written by this service match, so pruning never touches other files.
const FILE_PATTERN =
  /^guil-backup-(\d{4}-\d\d-\d\d)T(\d\d)-(\d\d)-(\d\d)-(\d{3})Z-([0-9a-f]{8})\.json$/

// The folder itself is the history, newest first: it survives restarts without extra bookkeeping.
async function listBackups(directory: string, profileId: string): Promise<BackupEntry[]> {
  let names: string[]
  try {
    names = await readdir(directory)
  } catch {
    return []
  }
  const entries: BackupEntry[] = []
  for (const name of names) {
    const match = FILE_PATTERN.exec(name)
    if (!match || match[6] !== profileId.slice(0, 8)) continue
    const [, day, hour, minute, second, millisecond] = match
    entries.push({ id: name, createdAt: `${day}T${hour}:${minute}:${second}.${millisecond}Z` })
  }
  return entries.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

async function readBackup(directory: string, id: string): Promise<ProfileJson> {
  return JSON.parse(await readFile(join(directory, id), 'utf8')) as ProfileJson
}

async function latestBackup(
  directory: string,
  profileId: string
): Promise<{ at: number; hash: string | null } | null> {
  const [latest] = await listBackups(directory, profileId)
  if (!latest) return null
  const at = Date.parse(latest.createdAt)
  try {
    return { at, hash: contentHash(await readBackup(directory, latest.id)) }
  } catch {
    return { at, hash: null }
  }
}

async function prune(directory: string, profileId: string, keep: number): Promise<void> {
  for (const entry of (await listBackups(directory, profileId)).slice(keep)) {
    try {
      await unlink(join(directory, entry.id))
    } catch (error) {
      console.error('Falha ao apagar backup antigo:', error)
    }
  }
}

async function stateFor(profileId: string, directory: string): Promise<State> {
  if (state?.profileId === profileId && state.directory === directory) return state
  const latest = await latestBackup(directory, profileId)
  state = {
    profileId,
    directory,
    lastBackupAt: latest?.at ?? null,
    checkedAt: latest?.at ?? null,
    lastHash: latest?.hash ?? null,
    // Catches changes left pending when the app or the profile was closed.
    changedAt: Date.now(),
    failedAt: null,
    lastError: null
  }
  return state
}

async function write(current: State, json: ProfileJson, keep: number): Promise<string> {
  onActivity?.(true)
  try {
    if (!isAbsolute(current.directory)) throw new Error(tr('autoBackupService.aPastaDeBackupE'))
    await mkdir(current.directory, { recursive: true })
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    const path = join(current.directory, `guil-backup-${stamp}${fileSuffix(current.profileId)}`)
    await writeFile(`${path}.tmp`, JSON.stringify(json, null, 2), 'utf8')
    await rename(`${path}.tmp`, path)
    current.lastBackupAt = current.checkedAt = Date.now()
    current.lastHash = contentHash(json)
    current.failedAt = null
    current.lastError = null
    await prune(current.directory, current.profileId, keep)
    return path
  } catch (error) {
    current.failedAt = Date.now()
    current.lastError =
      error instanceof Error ? error.message : tr('autoBackupService.falhaAoGravarOBackup')
    throw error
  } finally {
    onActivity?.(false)
  }
}

async function runDue(force: boolean): Promise<void> {
  const profileId = activeProfileId()
  if (!profileId || !profilesModel.selected()) return
  const settings = await readSettings()
  if (!settings.enabled) {
    state = null
    return
  }
  const current = await stateFor(profileId, directoryOf(settings))
  const now = Date.now()
  if (!force && current.failedAt !== null && now - current.failedAt < RETRY_AFTER_ERROR_MS) return
  if (settings.mode === 'interval') {
    const interval = autoBackupDurationMs(settings.intervalValue, settings.intervalUnit)
    if (current.checkedAt !== null && now - current.checkedAt < interval) return
  } else {
    if (current.changedAt === null) return
    const delay = autoBackupDurationMs(settings.delayValue, settings.delayUnit)
    if (!force && now - current.changedAt < delay) return
  }
  const json = await buildProfileJson()
  if (contentHash(json) === current.lastHash) {
    current.changedAt = null
    current.checkedAt = now
    return
  }
  await write(current, json, settings.maxBackups)
  current.changedAt = null
}

/** Generates the automatic backup if it is due. Never throws. */
export async function tick(): Promise<void> {
  try {
    await runDue(false)
  } catch (error) {
    console.error('Falha no backup automático:', error)
  }
}

/** On shutdown, a change still waiting for its delay is saved instead of being postponed. */
export async function flush(): Promise<void> {
  try {
    if ((await readSettings()).mode === 'change') await runDue(true)
  } catch (error) {
    console.error('Falha no backup automático:', error)
  }
}

/** Manual backup to the configured folder, even with automatic backups off. */
export async function backupNow(): Promise<BackupResult> {
  const profileId = activeProfileId()!
  const settings = await readSettings()
  const current = await stateFor(profileId, directoryOf(settings))
  return { path: await write(current, await buildProfileJson(), settings.maxBackups) }
}

export async function history(): Promise<BackupEntry[]> {
  return listBackups(directoryOf(await readSettings()), activeProfileId()!)
}

// The id must be one of the listed files; it is never used as a free path.
async function findBackup(id: string): Promise<ProfileJson> {
  const directory = directoryOf(await readSettings())
  const entries = await listBackups(directory, activeProfileId()!)
  if (!entries.some((entry) => entry.id === id))
    throw new ApiError(404, 'NOT_FOUND', tr('autoBackupService.esteBackupNaoEstaMais'))
  try {
    return await readBackup(directory, id)
  } catch {
    throw new ApiError(400, 'BACKUP_UNREADABLE', tr('autoBackupService.naoFoiPossivelLerO'))
  }
}

export async function diff(id: string): Promise<BackupDiff> {
  const incoming = await previewProfileJson(await findBackup(id))
  const { groups, totals } = diffProfileJson(await buildProfileJson(), incoming)
  return { hasChanges: totals.added + totals.removed + totals.updated > 0, groups, totals }
}

export async function restore(id: string): Promise<ProfileImportResult> {
  return applyProfileJson(await findBackup(id))
}

export async function status(): Promise<BackupStatus> {
  const settings = await readSettings()
  const current = await stateFor(activeProfileId()!, directoryOf(settings))
  return {
    directory: current.directory,
    lastBackupAt:
      current.lastBackupAt === null ? null : new Date(current.lastBackupAt).toISOString(),
    lastError: current.lastError
  }
}

export async function remove(id: string): Promise<void> {
  const directory = directoryOf(await readSettings())
  const entries = await listBackups(directory, activeProfileId()!)
  if (!entries.some((entry) => entry.id === id))
    throw new ApiError(404, 'NOT_FOUND', tr('autoBackupService.esteBackupNaoEstaMais'))
  await unlink(join(directory, id))
}

/** Only this profile's backups in the current folder; any other file stays. */
export async function removeAll(): Promise<void> {
  const directory = directoryOf(await readSettings())
  let failed = 0
  for (const entry of await listBackups(directory, activeProfileId()!)) {
    try {
      await unlink(join(directory, entry.id))
    } catch (error) {
      failed += 1
      console.error('Falha ao apagar backup:', error)
    }
  }
  if (failed)
    throw new ApiError(
      500,
      'BACKUP_DELETE_FAILED',
      tr('autoBackupService.naoFoiPossivelApagarBackup', { failed })
    )
}
