import { createHash, randomUUID } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { app } from 'electron'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import { getDatabase } from './database'
import { requireProfile } from './profiles'
import { PREFERENCES_KEY, validatePreferences } from '../shared/preferences'
import { MAX_TAGS, MAX_TAGS_PER_TASK, MAX_TASK_STATUSES } from '../shared/config'
import type { BackupPreview } from '../shared/profile'

const tables = [
  'task_statuses',
  'tasks',
  'tags',
  'task_tags',
  'time_entries',
  'time_adjustments',
  'app_settings'
] as const
type Rows = Record<(typeof tables)[number], Record<string, SQLInputValue>[]>
interface Backup {
  format: 'guil-backup'
  version: 1
  exportedAt: string
  data: Rows
  checksum: string
}
let pending: { token: string; profileId: string; backup: Backup } | null = null
const digest = (data: Rows): string =>
  createHash('sha256').update(JSON.stringify(data)).digest('hex')

export function exportBackup(): string {
  requireProfile()
  const exportedAt = new Date().toISOString()
  const data = Object.fromEntries(
    tables.map((table) => [table, getDatabase().prepare(`SELECT * FROM ${table}`).all()])
  ) as Rows
  // A backup is a snapshot: elapsed time is retained, timers resume only by user action.
  data.time_entries = data.time_entries.map((row) => ({
    ...row,
    ended_at: row.ended_at ?? exportedAt
  }))
  return JSON.stringify(
    { format: 'guil-backup', version: 1, exportedAt, data, checksum: digest(data) },
    null,
    2
  )
}

function insertRows(db: DatabaseSync, data: Rows): void {
  db.exec('PRAGMA defer_foreign_keys = ON')
  for (const table of [...tables].reverse()) db.exec(`DELETE FROM ${table}`)
  for (const table of tables) {
    const info = db.prepare(`PRAGMA table_info(${table})`).all() as {
      name: string
      type: string
      notnull: number
    }[]
    const columns = info.map((c) => c.name)
    const statement = db.prepare(
      `INSERT INTO ${table} (${columns.join(',')}) VALUES (${columns.map(() => '?').join(',')})`
    )
    if (!Array.isArray(data[table]) || data[table].length > 100_000)
      throw new Error(`Tabela inválida: ${table}.`)
    for (const row of data[table]) {
      if (
        !row ||
        typeof row !== 'object' ||
        Object.keys(row).length !== columns.length ||
        columns.some((c) => !Object.hasOwn(row, c))
      )
        throw new Error(`Registro inválido: ${table}.`)
      if (
        Object.values(row).some(
          (v) =>
            v !== null && typeof v !== 'string' && (typeof v !== 'number' || !Number.isFinite(v))
        )
      )
        throw new Error('O backup contém valores inválidos.')
      for (const column of info) {
        const val = row[column.name]
        if (val === null && !column.notnull) continue
        if (
          (column.type === 'TEXT' && typeof val !== 'string') ||
          (column.type === 'INTEGER' && !Number.isSafeInteger(val))
        )
          throw new Error(`Tipo de campo inválido: ${table}.${column.name}.`)
      }
      statement.run(...columns.map((c) => row[c]))
    }
  }
}

function validateBackup(value: unknown): Backup {
  const backup = value as Backup
  if (
    !backup ||
    backup.format !== 'guil-backup' ||
    backup.version !== 1 ||
    !backup.data ||
    Object.keys(backup.data).sort().join() !== [...tables].sort().join() ||
    typeof backup.exportedAt !== 'string' ||
    !Number.isFinite(Date.parse(backup.exportedAt)) ||
    backup.checksum !== digest(backup.data)
  )
    throw new Error('Arquivo inválido, versão incompatível ou integridade comprometida.')
  const stage = new DatabaseSync(':memory:')
  try {
    stage.exec('PRAGMA foreign_keys = ON')
    const schema = getDatabase()
      .prepare(
        "SELECT sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY type DESC, rowid"
      )
      .all() as { sql: string }[]
    for (const row of schema) stage.exec(row.sql)
    stage.exec('BEGIN')
    insertRows(stage, backup.data)
    if (stage.prepare('PRAGMA foreign_key_check').all().length)
      throw new Error('Referências ausentes no backup.')
    const invalid = (sql: string): boolean => !!stage.prepare(sql).get()
    if (
      invalid(
        'SELECT 1 FROM tasks WHERE status NOT IN (SELECT name FROM task_statuses) OR length(title) > 500 OR length(description) > 10000 OR position < 0 OR parent_task_id = id OR (start_at IS NOT NULL AND due_at IS NOT NULL AND start_at > due_at)'
      ) ||
      invalid(
        'SELECT 1 FROM tasks t JOIN tasks p ON t.parent_task_id = p.id WHERE p.parent_task_id IS NOT NULL'
      ) ||
      invalid(
        'SELECT 1 FROM task_statuses WHERE is_initial NOT IN (0,1) OR is_completed NOT IN (0,1) OR is_cancelled NOT IN (0,1) OR is_initial + is_completed + is_cancelled > 1 OR length(trim(name)) = 0'
      ) ||
      ['is_initial', 'is_completed', 'is_cancelled'].some(
        (flag) =>
          (
            stage.prepare(`SELECT COUNT(*) AS n FROM task_statuses WHERE ${flag} = 1`).get() as {
              n: number
            }
          ).n !== 1
      )
    )
      throw new Error('Tarefas ou status inconsistentes no backup.')
    const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i
    for (const table of ['tasks', 'tags', 'time_entries', 'time_adjustments'] as const) {
      if (backup.data[table].some((row) => !uuid.test(String(row.id))))
        throw new Error('Identificador inválido no backup.')
    }
    for (const table of ['tags', 'task_statuses'] as const) {
      const names = new Set<string>()
      for (const row of backup.data[table]) {
        const name = String(row.name).trim().toLocaleLowerCase('pt-BR')
        if (
          !name ||
          name.length > 40 ||
          names.has(name) ||
          !/^#[0-9a-f]{6}$/i.test(String(row.color))
        )
          throw new Error('Nomes duplicados ou cores inválidas no backup.')
        names.add(name)
      }
    }
    for (const table of ['tasks', 'time_entries', 'time_adjustments', 'app_settings'] as const) {
      for (const row of backup.data[table]) {
        for (const [key, val] of Object.entries(row)) {
          if (
            key.endsWith('_at') &&
            val !== null &&
            (typeof val !== 'string' ||
              !Number.isFinite(Date.parse(val)) ||
              new Date(val).toISOString() !== val)
          )
            throw new Error('Data inválida no backup.')
        }
      }
    }
    if (
      backup.data.time_entries.some(
        (r) => r.ended_at === null || String(r.ended_at) < String(r.started_at)
      )
    )
      throw new Error('Sessão de tempo inválida.')
    for (const row of backup.data.app_settings) {
      if (!String(row.key).trim() || String(row.key).length > 200)
        throw new Error('Chave de preferência inválida.')
      const value = JSON.parse(String(row.value)) as unknown
      if (row.key === PREFERENCES_KEY) validatePreferences(value)
    }
    if (
      (MAX_TAGS && backup.data.tags.length > MAX_TAGS) ||
      (MAX_TASK_STATUSES && backup.data.task_statuses.length > MAX_TASK_STATUSES) ||
      (MAX_TAGS_PER_TASK &&
        invalid(`SELECT 1 FROM task_tags GROUP BY task_id HAVING COUNT(*) > ${MAX_TAGS_PER_TASK}`))
    )
      throw new Error('O backup excede os limites de tags ou status.')
    stage.exec('COMMIT')
    return backup
  } finally {
    stage.close()
  }
}

export function inspectBackup(content: string): BackupPreview {
  pending = null
  const profile = requireProfile()
  if (Buffer.byteLength(content) > 50 * 1024 * 1024) throw new Error('O limite do backup é 50 MB.')
  const backup = validateBackup(JSON.parse(content))
  const token = randomUUID()
  pending = { token, profileId: profile.id, backup }
  return {
    token,
    tasks: backup.data.tasks.length,
    tags: backup.data.tags.length,
    statuses: backup.data.task_statuses.length,
    sessions: backup.data.time_entries.length,
    exportedAt: backup.exportedAt
  }
}

export function restoreBackup(token: string): string {
  const profile = requireProfile()
  if (!pending || token !== pending.token || profile.id !== pending.profileId)
    throw new Error('Selecione e valide o backup novamente.')
  const backup = pending.backup
  const directory = join(app.getPath('userData'), 'data', 'recovery', profile.id)
  mkdirSync(directory, { recursive: true })
  const recovery = join(directory, `${Date.now()}-${randomUUID()}.json`)
  writeFileSync(recovery, exportBackup(), { encoding: 'utf8', flag: 'wx' })
  const db = getDatabase()
  db.exec('BEGIN IMMEDIATE')
  try {
    insertRows(db, backup.data)
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
  pending = null
  return recovery
}
