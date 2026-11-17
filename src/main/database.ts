import { app } from 'electron'
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

type Migration = { version: number; sql: string }

const migrations: Migration[] = [
  {
    version: 1,
    sql: `CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY NOT NULL,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    );`
  }
]

let database: DatabaseSync | null = null

export function getDatabase(): DatabaseSync {
  if (database) return database

  const path = join(app.getPath('userData'), 'data', 'guil.sqlite')
  mkdirSync(dirname(path), { recursive: true })
  const connection = new DatabaseSync(path)

  try {
    connection.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;')
    connection.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY NOT NULL,
      applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    );`)

    const applied = new Set(
      (
        connection.prepare('SELECT version FROM schema_migrations').all() as { version: number }[]
      ).map((row) => row.version)
    )

    for (const migration of migrations) {
      if (applied.has(migration.version)) continue
      connection.exec('BEGIN')
      try {
        connection.exec(migration.sql)
        connection
          .prepare('INSERT INTO schema_migrations (version) VALUES (?)')
          .run(migration.version)
        connection.exec('COMMIT')
      } catch (error) {
        connection.exec('ROLLBACK')
        throw error
      }
    }

    database = connection
    return connection
  } catch (error) {
    connection.close()
    throw error
  }
}

export function closeDatabase(): void {
  database?.close()
  database = null
}

export function readSetting(key: string): unknown | null {
  validateKey(key)
  const row = getDatabase().prepare('SELECT value FROM app_settings WHERE key = ?').get(key) as
    { value: string } | undefined
  if (!row) return null
  try {
    return JSON.parse(row.value) as unknown
  } catch {
    throw new Error('O valor persistido está corrompido.')
  }
}

export function writeSetting(key: string, value: unknown): void {
  validateKey(key)
  let serialized: string
  try {
    serialized = JSON.stringify(value)
  } catch {
    throw new Error('O valor não pode ser convertido para JSON.')
  }
  if (serialized === undefined) throw new Error('O valor não pode ser convertido para JSON.')
  getDatabase()
    .prepare(
      `INSERT INTO app_settings (key, value, updated_at)
       VALUES (?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
    )
    .run(key, serialized)
}

export function removeSetting(key: string): boolean {
  validateKey(key)
  return getDatabase().prepare('DELETE FROM app_settings WHERE key = ?').run(key).changes > 0
}

function validateKey(key: string): void {
  if (typeof key !== 'string' || key.trim().length === 0 || key.length > 200) {
    throw new Error('A chave deve conter entre 1 e 200 caracteres.')
  }
}
