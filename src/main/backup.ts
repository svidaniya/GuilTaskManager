import { createHash, randomUUID } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { app } from 'electron'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import { getDatabase, validateTaskTemplateContent } from './database'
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
  'app_settings',
  'task_templates',
  'task_routines',
  'routine_executions'
] as const
type Rows = Record<(typeof tables)[number], Record<string, SQLInputValue>[]>
interface Backup {
  format: 'guil-backup'
  version: 1
  appVersion?: string
  exportedAt: string
  data: Rows
  checksum: string
  skippedRecords?: number
}
let pending: { token: string; profileId: string; backup: Backup } | null = null
const digest = (data: Rows, appVersion?: string): string =>
  createHash('sha256')
    .update(JSON.stringify(appVersion === undefined ? data : { appVersion, data }))
    .digest('hex')
const getAppVersion = (): string =>
  typeof app.getVersion === 'function' ? app.getVersion() : '0.0.0'

export function exportBackup(): string {
  requireProfile()
  const appVersion = getAppVersion()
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
    {
      format: 'guil-backup',
      version: 1,
      appVersion,
      exportedAt,
      data,
      checksum: digest(data, appVersion)
    },
    null,
    2
  )
}

function insertRows(db: DatabaseSync, data: Rows): number {
  db.exec('PRAGMA defer_foreign_keys = ON')
  for (const table of [...tables].reverse()) db.exec(`DELETE FROM ${table}`)
  let skipped = 0
  for (const table of tables) {
    const info = db.prepare(`PRAGMA table_info(${table})`).all() as {
      name: string
      type: string
      notnull: number
      dflt_value: unknown
    }[]
    const columnNames = new Set(info.map((column) => column.name))
    const sourceRows = Array.isArray(data[table]) ? data[table] : []
    if (!Array.isArray(data[table])) skipped++
    if (sourceRows.length > 100_000) skipped += sourceRows.length - 100_000
    const rows = sourceRows.slice(0, 100_000)
    const imported: Record<string, SQLInputValue>[] = []
    for (const row of rows) {
      if (!row || typeof row !== 'object' || Array.isArray(row)) {
        skipped++
        continue
      }
      if (Object.keys(row).some((column) => !columnNames.has(column))) {
        skipped++
        continue
      }
      const names: string[] = []
      const values: SQLInputValue[] = []
      let valid = true
      for (const column of info) {
        if (!Object.hasOwn(row, column.name)) {
          if (column.notnull && column.dflt_value === null) valid = false
          continue
        }
        const value = row[column.name]
        if (
          value !== null &&
          typeof value !== 'string' &&
          (typeof value !== 'number' || !Number.isFinite(value))
        ) {
          valid = false
          break
        }
        if (
          value !== null &&
          ((column.type === 'TEXT' && typeof value !== 'string') ||
            (column.type === 'INTEGER' && !Number.isSafeInteger(value)))
        ) {
          valid = false
          break
        }
        names.push(column.name)
        values.push(value)
      }
      if (!valid || !names.length) {
        skipped++
        continue
      }
      try {
        const result = db
          .prepare(
            `INSERT INTO ${table} (${names.join(',')}) VALUES (${names.map(() => '?').join(',')})`
          )
          .run(...values)
        const importedRow = db
          .prepare(`SELECT * FROM ${table} WHERE rowid=?`)
          .get(result.lastInsertRowid)
        if (importedRow) imported.push(importedRow as Record<string, SQLInputValue>)
      } catch (error) {
        if (/UNIQUE constraint failed|PRIMARY KEY/i.test(String(error))) {
          throw new Error('Backup contains duplicate records.', { cause: error })
        }
        skipped++
      }
    }
    data[table] = imported
  }
  return skipped
}

function pruneRows(db: DatabaseSync, table: (typeof tables)[number], where: string): number {
  const rows = db.prepare(`SELECT rowid FROM ${table} WHERE ${where}`).all() as { rowid: number }[]
  for (const row of rows) db.prepare(`DELETE FROM ${table} WHERE rowid=?`).run(row.rowid)
  return rows.length
}

function syncRows(db: DatabaseSync, data: Rows): void {
  for (const table of tables) {
    data[table] = db.prepare(`SELECT * FROM ${table}`).all() as Record<string, SQLInputValue>[]
  }
}
function validateBackup(value: unknown): Backup {
  const backup = value as Backup
  const rawData = backup?.data as unknown as Record<string, unknown> | undefined
  const dataTables = rawData && typeof rawData === 'object' ? Object.keys(rawData) : []
  const legacyBackup =
    dataTables.includes('task_statuses') && !dataTables.includes('task_templates')
  if (
    !backup ||
    backup.format !== 'guil-backup' ||
    backup.version !== 1 ||
    (backup.appVersion !== undefined &&
      (typeof backup.appVersion !== 'string' ||
        !/^\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/.test(backup.appVersion))) ||
    !rawData ||
    Array.isArray(rawData) ||
    !dataTables.some((table) => (tables as readonly string[]).includes(table)) ||
    typeof backup.exportedAt !== 'string' ||
    !Number.isFinite(Date.parse(backup.exportedAt)) ||
    (backup.checksum !== digest(backup.data, backup.appVersion) &&
      backup.checksum !== digest(backup.data))
  )
    throw new Error('Invalid backup format or checksum.')
  let skippedRecords = dataTables
    .filter((table) => !(tables as readonly string[]).includes(table))
    .reduce(
      (total, table) => total + (Array.isArray(rawData[table]) ? rawData[table].length : 1),
      0
    )
  const normalizedData = Object.fromEntries(
    tables.map((table) => {
      const rows = rawData[table]
      if (rows === undefined) return [table, []]
      if (Array.isArray(rows)) return [table, rows]
      skippedRecords++
      return [table, []]
    })
  ) as Rows
  backup.data = normalizedData
  backup.skippedRecords = skippedRecords
  if (legacyBackup) backup.data.task_templates = []
  const validTemplateRows = backup.data.task_templates.filter(
    (row) => row && typeof row === 'object' && !Array.isArray(row)
  )
  backup.skippedRecords += backup.data.task_templates.length - validTemplateRows.length
  backup.data.task_templates = validTemplateRows
  for (const row of backup.data.task_templates) {
    for (const column of ['start_offset_days', 'start_time', 'due_offset_days', 'due_time']) {
      if (!Object.hasOwn(row, column)) row[column] = null
    }
    if (!Object.hasOwn(row, 'start_offset_minutes')) {
      row.start_offset_minutes =
        row.start_offset_days === null ? null : Number(row.start_offset_days ?? 0) * 1440
    }
    if (!Object.hasOwn(row, 'due_offset_minutes')) {
      row.due_offset_minutes =
        row.due_offset_days === null ? null : Number(row.due_offset_days ?? 0) * 1440
    }
    if (!Object.hasOwn(row, 'start_schedule_mode')) {
      const legacyFixed = row.start_offset_days != null && row.start_time != null
      const legacyMinutes =
        row.start_offset_minutes == null ? null : Number(row.start_offset_minutes)
      row.start_schedule_mode = legacyFixed ? 'fixed' : legacyMinutes === null ? null : 'after'
      row.start_day_offset = legacyFixed
        ? row.start_offset_days
        : legacyMinutes === null
          ? null
          : Math.floor(legacyMinutes / 1440)
      row.start_fixed_time = legacyFixed ? row.start_time : null
      row.start_elapsed_minutes =
        legacyFixed || legacyMinutes === null ? null : legacyMinutes % 1440
    }
    if (!Object.hasOwn(row, 'due_schedule_mode')) {
      const legacyFixed = row.due_offset_days != null && row.due_time != null
      const legacyMinutes = row.due_offset_minutes == null ? null : Number(row.due_offset_minutes)
      row.due_schedule_mode = legacyFixed ? 'fixed' : legacyMinutes === null ? null : 'after'
      row.due_day_offset = legacyFixed
        ? row.due_offset_days
        : legacyMinutes === null
          ? null
          : Math.floor(legacyMinutes / 1440)
      row.due_fixed_time = legacyFixed ? row.due_time : null
      row.due_elapsed_minutes = legacyFixed || legacyMinutes === null ? null : legacyMinutes % 1440
    }
  }
  for (const flag of ['is_initial', 'is_completed', 'is_cancelled'] as const) {
    const hasValidRole = backup.data.task_statuses.some(
      (row) =>
        row &&
        row[flag] === 1 &&
        typeof row.name === 'string' &&
        row.name.trim().length > 0 &&
        /^#[0-9a-f]{6}$/i.test(String(row.color))
    )
    if (!hasValidRole) {
      const fallback = getDatabase()
        .prepare(`SELECT * FROM task_statuses WHERE ${flag}=1 LIMIT 1`)
        .get() as Record<string, SQLInputValue> | undefined
      if (fallback) {
        const existingIndex = backup.data.task_statuses.findIndex(
          (row) =>
            String(row.name).toLocaleLowerCase('pt-BR') ===
            String(fallback.name).toLocaleLowerCase('pt-BR')
        )
        if (existingIndex >= 0) {
          backup.data.task_statuses[existingIndex] = {
            ...backup.data.task_statuses[existingIndex],
            is_initial: flag === 'is_initial' ? 1 : 0,
            is_completed: flag === 'is_completed' ? 1 : 0,
            is_cancelled: flag === 'is_cancelled' ? 1 : 0,
            color: fallback.color
          }
        } else {
          backup.data.task_statuses.push(fallback)
        }
      }
    }
  }
  const sourceRecordCount = tables.reduce((total, table) => total + backup.data[table].length, 0)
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
    backup.skippedRecords += insertRows(stage, backup.data)
    const invalidTaskStatuses = stage
      .prepare(
        `SELECT COUNT(*) AS count FROM tasks
         WHERE status NOT IN (SELECT name FROM task_statuses)`
      )
      .get() as { count: number }
    if (invalidTaskStatuses.count > 0) throw new Error('Backup tasks reference unknown statuses.')
    let violations = stage.prepare('PRAGMA foreign_key_check').all() as {
      table: string
      rowid: number | null
    }[]
    while (violations.length) {
      let removed = 0
      for (const violation of violations) {
        if (violation.rowid !== null && (tables as readonly string[]).includes(violation.table)) {
          removed += pruneRows(
            stage,
            violation.table as (typeof tables)[number],
            `rowid=${violation.rowid}`
          )
        }
      }
      if (!removed) break
      backup.skippedRecords += removed
      violations = stage.prepare('PRAGMA foreign_key_check').all() as typeof violations
    }
    const templateRows = stage.prepare('SELECT rowid, * FROM task_templates').all() as Record<
      string,
      unknown
    >[]
    const availableTagIds = new Set(
      (stage.prepare('SELECT id FROM tags').all() as { id: string }[]).map((row) => row.id)
    )
    for (const row of templateRows) {
      try {
        const templateTagIds = JSON.parse(String(row.tag_ids_json)) as unknown
        if (
          !Array.isArray(templateTagIds) ||
          templateTagIds.some((id) => typeof id !== 'string' || !availableTagIds.has(id))
        )
          throw new Error('Template tags are not recoverable.')
        const content = validateTaskTemplateContent(
          {
            title: row.title,
            description: row.description,
            priority: row.priority,
            estimatedSeconds: row.estimated_seconds,
            tagIds: templateTagIds,
            startScheduleMode: row.start_schedule_mode,
            startDayOffset: row.start_day_offset,
            startFixedTime: row.start_fixed_time,
            startElapsedMinutes: row.start_elapsed_minutes,
            dueScheduleMode: row.due_schedule_mode,
            dueDayOffset: row.due_day_offset,
            dueFixedTime: row.due_fixed_time,
            dueElapsedMinutes: row.due_elapsed_minutes,
            subtasks: JSON.parse(String(row.subtasks_json))
          },
          false
        )
        stage
          .prepare('UPDATE task_templates SET subtasks_json=? WHERE rowid=?')
          .run(JSON.stringify(content.subtasks), row.rowid as number)
      } catch {
        backup.skippedRecords += pruneRows(stage, 'task_templates', `rowid=${Number(row.rowid)}`)
      }
    }
    backup.skippedRecords += pruneRows(
      stage,
      'tasks',
      'length(trim(title)) = 0 OR length(title) > 500 OR length(description) > 10000 OR position < 0 OR parent_task_id = id OR (start_at IS NOT NULL AND due_at IS NOT NULL AND start_at > due_at)'
    )
    backup.skippedRecords += pruneRows(
      stage,
      'tasks',
      'parent_task_id IN (SELECT id FROM tasks WHERE parent_task_id IS NOT NULL)'
    )
    backup.skippedRecords += pruneRows(
      stage,
      'task_statuses',
      "is_initial NOT IN (0,1) OR is_completed NOT IN (0,1) OR is_cancelled NOT IN (0,1) OR is_initial + is_completed + is_cancelled > 1 OR length(trim(name)) = 0 OR length(name) > 40 OR color NOT GLOB '#[0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f]'"
    )
    for (const flag of ['is_initial', 'is_completed', 'is_cancelled']) {
      const roleRows = stage
        .prepare(`SELECT rowid FROM task_statuses WHERE ${flag}=1 ORDER BY rowid`)
        .all() as { rowid: number }[]
      for (const duplicate of roleRows.slice(1)) {
        backup.skippedRecords += pruneRows(stage, 'task_statuses', `rowid=${duplicate.rowid}`)
      }
      if (!roleRows.length) {
        const fallback = getDatabase()
          .prepare(`SELECT * FROM task_statuses WHERE ${flag}=1 LIMIT 1`)
          .get() as Record<string, SQLInputValue> | undefined
        if (fallback) {
          const existing = stage
            .prepare('SELECT rowid FROM task_statuses WHERE name=? COLLATE NOCASE')
            .get(fallback.name) as { rowid: number } | undefined
          if (existing) {
            stage
              .prepare(
                `UPDATE task_statuses SET is_initial=0, is_completed=0, is_cancelled=0, ${flag}=1 WHERE rowid=?`
              )
              .run(existing.rowid)
          } else {
            const columns = Object.keys(fallback)
            stage
              .prepare(
                `INSERT INTO task_statuses (${columns.join(',')}) VALUES (${columns.map(() => '?').join(',')})`
              )
              .run(...columns.map((column) => fallback[column]))
          }
        }
      }
    }
    if (MAX_TASK_STATUSES) {
      const excessStatuses = stage
        .prepare(
          'SELECT rowid FROM task_statuses WHERE is_initial=0 AND is_completed=0 AND is_cancelled=0 ORDER BY position DESC, rowid DESC LIMIT -1 OFFSET ?'
        )
        .all(Math.max(0, MAX_TASK_STATUSES - 3)) as { rowid: number }[]
      for (const row of excessStatuses) {
        backup.skippedRecords += pruneRows(stage, 'task_statuses', `rowid=${row.rowid}`)
      }
    }
    const idPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i
    for (const table of [
      'tasks',
      'tags',
      'time_entries',
      'time_adjustments',
      'task_templates'
    ] as const) {
      const rows = stage.prepare(`SELECT rowid, id FROM ${table}`).all() as {
        rowid: number
        id: string
      }[]
      for (const row of rows) {
        if (!idPattern.test(String(row.id))) {
          backup.skippedRecords += pruneRows(stage, table, `rowid=${row.rowid}`)
        }
      }
    }
    for (const table of ['tags', 'task_statuses'] as const) {
      const rows = stage.prepare(`SELECT rowid, name, color FROM ${table}`).all() as {
        rowid: number
        name: string
        color: string
      }[]
      const seen = new Set<string>()
      for (const row of rows) {
        const name = String(row.name).trim().toLocaleLowerCase('pt-BR')
        if (
          !name ||
          name.length > 40 ||
          seen.has(name) ||
          !/^#[0-9a-f]{6}$/i.test(String(row.color))
        ) {
          backup.skippedRecords += pruneRows(stage, table, `rowid=${row.rowid}`)
        } else {
          seen.add(name)
        }
      }
    }
    if (MAX_TAGS) {
      const extraTags = stage
        .prepare('SELECT rowid FROM tags ORDER BY rowid LIMIT -1 OFFSET ?')
        .all(MAX_TAGS) as { rowid: number }[]
      for (const row of extraTags)
        backup.skippedRecords += pruneRows(stage, 'tags', `rowid=${row.rowid}`)
    }
    if (MAX_TAGS_PER_TASK) {
      const links = stage
        .prepare('SELECT rowid, task_id FROM task_tags ORDER BY task_id, rowid')
        .all() as { rowid: number; task_id: string }[]
      const counts = new Map<string, number>()
      for (const link of links) {
        const count = counts.get(link.task_id) ?? 0
        if (count >= MAX_TAGS_PER_TASK) {
          backup.skippedRecords += pruneRows(stage, 'task_tags', `rowid=${link.rowid}`)
        } else {
          counts.set(link.task_id, count + 1)
        }
      }
    }
    const foreignViolations = stage.prepare('PRAGMA foreign_key_check').all() as {
      table: string
      rowid: number | null
    }[]
    for (const violation of foreignViolations) {
      if (violation.rowid !== null && (tables as readonly string[]).includes(violation.table)) {
        backup.skippedRecords += pruneRows(
          stage,
          violation.table as (typeof tables)[number],
          `rowid=${violation.rowid}`
        )
      }
    }
    const timestampTables = [
      'tasks',
      'time_entries',
      'time_adjustments',
      'app_settings',
      'task_templates'
    ] as const
    for (const table of timestampTables) {
      const rows = stage.prepare(`SELECT rowid, * FROM ${table}`).all() as Record<string, unknown>[]
      for (const row of rows) {
        const invalidDate = Object.entries(row).some(
          ([key, value]) =>
            key.endsWith('_at') &&
            value !== null &&
            (typeof value !== 'string' ||
              !Number.isFinite(Date.parse(value)) ||
              new Date(value).toISOString() !== value)
        )
        if (invalidDate)
          backup.skippedRecords += pruneRows(stage, table, `rowid=${Number(row.rowid)}`)
      }
    }
    const timeRows = stage
      .prepare('SELECT rowid, started_at, ended_at FROM time_entries')
      .all() as {
      rowid: number
      started_at: string
      ended_at: string | null
    }[]
    for (const row of timeRows) {
      if (row.ended_at === null && backup.exportedAt >= row.started_at) {
        stage
          .prepare('UPDATE time_entries SET ended_at=? WHERE rowid=?')
          .run(backup.exportedAt, row.rowid)
      } else if (row.ended_at === null || row.ended_at < row.started_at) {
        backup.skippedRecords += pruneRows(stage, 'time_entries', `rowid=${row.rowid}`)
      }
    }
    const settings = stage.prepare('SELECT rowid, key, value FROM app_settings').all() as {
      rowid: number
      key: string
      value: string
    }[]
    for (const row of settings) {
      try {
        if (!row.key.trim() || row.key.length > 200) throw new Error('Invalid key')
        const setting = JSON.parse(row.value) as unknown
        if (row.key === PREFERENCES_KEY) validatePreferences(setting)
      } catch {
        backup.skippedRecords += pruneRows(stage, 'app_settings', `rowid=${row.rowid}`)
      }
    }
    const remainingViolations = stage.prepare('PRAGMA foreign_key_check').all() as {
      table: string
      rowid: number | null
    }[]
    for (const violation of remainingViolations) {
      if (violation.rowid !== null && (tables as readonly string[]).includes(violation.table)) {
        backup.skippedRecords += pruneRows(
          stage,
          violation.table as (typeof tables)[number],
          `rowid=${violation.rowid}`
        )
      }
    }
    syncRows(stage, backup.data)
    const importedRecordCount = tables.reduce(
      (total, table) => total + backup.data[table].length,
      0
    )
    backup.skippedRecords = Math.max(backup.skippedRecords, sourceRecordCount - importedRecordCount)
    if (backup.skippedRecords > 0) throw new Error('Backup contains invalid records.')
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
    appVersion: backup.appVersion ?? null,
    versionMismatch: backup.appVersion !== getAppVersion(),
    skippedRecords: backup.skippedRecords ?? 0,
    tasks: backup.data.tasks.length,
    tags: backup.data.tags.length,
    statuses: backup.data.task_statuses.length,
    sessions: backup.data.time_entries.length,
    templates: backup.data.task_templates.length,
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
