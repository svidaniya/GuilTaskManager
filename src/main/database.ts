import { randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { app } from 'electron'
import type {
  CreateTaskInput,
  Task,
  TaskPriority,
  TaskStatus,
  UpdateTaskInput
} from '../shared/task'

type Migration = { version: number; sql: string }

const migrations: Migration[] = [
  {
    version: 1,
    sql: `CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY NOT NULL,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    );`
  },
  {
    version: 2,
    sql: `CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY NOT NULL,
      title TEXT NOT NULL CHECK (length(trim(title)) > 0),
      status TEXT NOT NULL CHECK (status IN ('Pendente', 'Em andamento', 'Pausada', 'Concluída', 'Cancelada')),
      position INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_tasks_position ON tasks (position, created_at);`
  },
  {
    version: 3,
    sql: `ALTER TABLE tasks ADD COLUMN description TEXT NOT NULL DEFAULT '';
    ALTER TABLE tasks ADD COLUMN start_at TEXT;
    ALTER TABLE tasks ADD COLUMN due_at TEXT;
    ALTER TABLE tasks ADD COLUMN estimated_minutes INTEGER CHECK (estimated_minutes IS NULL OR estimated_minutes >= 0);
    ALTER TABLE tasks ADD COLUMN priority TEXT NOT NULL DEFAULT 'Normal'
      CHECK (priority IN ('Urgente', 'Alta', 'Normal', 'Baixa'));`
  },
  {
    version: 4,
    sql: `ALTER TABLE tasks ADD COLUMN estimated_seconds INTEGER
      CHECK (estimated_seconds IS NULL OR estimated_seconds >= 0);
    UPDATE tasks SET estimated_seconds = estimated_minutes * 60
      WHERE estimated_minutes IS NOT NULL AND estimated_minutes <= 150119987579016;`
  },
  {
    version: 5,
    sql: `ALTER TABLE tasks RENAME COLUMN priority TO priority_legacy;
    ALTER TABLE tasks ADD COLUMN priority TEXT
      CHECK (priority IS NULL OR priority IN ('Urgente', 'Alta', 'Normal', 'Baixa'));
    UPDATE tasks SET priority = priority_legacy;`
  },
  {
    version: 6,
    sql: `ALTER TABLE tasks ADD COLUMN completed_at TEXT;
    UPDATE tasks SET completed_at = updated_at WHERE status = 'Concluída';`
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

export function listTasks(): Task[] {
  return getDatabase()
    .prepare(
      `SELECT id, title, status, position, created_at AS createdAt, updated_at AS updatedAt,
              completed_at AS completedAt,
              description, start_at AS startAt, due_at AS dueAt,
              estimated_seconds AS estimatedSeconds, priority
       FROM tasks ORDER BY position ASC, created_at ASC, id ASC`
    )
    .all() as unknown as Task[]
}

export function createTask(input: CreateTaskInput): Task {
  const title = validateTaskTitle(input?.title)
  const connection = getDatabase()
  const position = (
    connection.prepare('SELECT COALESCE(MAX(position), -1) + 1 AS next FROM tasks').get() as {
      next: number
    }
  ).next
  const now = new Date().toISOString()
  const task: Task = {
    id: randomUUID(),
    title,
    status: 'Pendente',
    position,
    createdAt: now,
    updatedAt: now,
    completedAt: null,
    description: '',
    startAt: null,
    dueAt: null,
    estimatedSeconds: null,
    priority: null
  }
  connection
    .prepare(
      `INSERT INTO tasks (id, title, status, position, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(task.id, task.title, task.status, task.position, task.createdAt, task.updatedAt)
  return task
}

export function updateTask(id: string, input: UpdateTaskInput): Task {
  validateTaskId(id)
  const title = validateTaskTitle(input?.title)
  const currentTask = getTask(id)
  const description =
    input.description === undefined
      ? currentTask.description
      : validateDescription(input.description)
  let startAt =
    input.startAt === undefined ? currentTask.startAt : validateDate(input.startAt, 'início')
  let dueAt = input.dueAt === undefined ? currentTask.dueAt : validateDate(input.dueAt, 'prazo')
  if (startAt && dueAt && startAt > dueAt) {
    if (input.dueAt !== undefined && input.startAt === undefined) {
      startAt = null
    } else {
      dueAt = null
    }
  }
  const estimatedSeconds =
    input.estimatedSeconds === undefined
      ? currentTask.estimatedSeconds
      : validateEstimatedSeconds(input.estimatedSeconds)
  const priority =
    input.priority === undefined ? currentTask.priority : validatePriority(input.priority)
  const updatedAt = new Date().toISOString()
  const result = getDatabase()
    .prepare(
      `UPDATE tasks SET title = ?, description = ?, start_at = ?, due_at = ?,
       estimated_seconds = ?, priority = ?, updated_at = ? WHERE id = ?`
    )
    .run(title, description, startAt, dueAt, estimatedSeconds, priority, updatedAt, id)
  if (result.changes === 0) throw new Error('A tarefa não foi encontrada.')
  return getTask(id)
}

export function setTaskStatus(id: string, status: TaskStatus): Task {
  validateTaskId(id)
  if (!['Pendente', 'Em andamento', 'Pausada'].includes(status)) {
    throw new Error('Use a ação específica para concluir, reabrir ou cancelar a tarefa.')
  }
  const currentTask = getTask(id)
  if (currentTask.status === 'Concluída' || currentTask.status === 'Cancelada') {
    throw new Error('Reabra a tarefa antes de alterar seu status.')
  }
  return updateStatus(id, status)
}

export function completeTask(id: string): Task {
  validateTaskId(id)
  if (getTask(id).status === 'Cancelada') {
    throw new Error('Reabra a tarefa cancelada antes de concluí-la.')
  }
  return updateStatus(id, 'Concluída')
}

export function reopenTask(id: string): Task {
  validateTaskId(id)
  return updateStatus(id, 'Pendente')
}

export function cancelTask(id: string): Task {
  validateTaskId(id)
  return updateStatus(id, 'Cancelada')
}

export function deleteTask(id: string): boolean {
  validateTaskId(id)
  return getDatabase().prepare('DELETE FROM tasks WHERE id = ?').run(id).changes > 0
}

function updateStatus(id: string, status: TaskStatus): Task {
  validateTaskId(id)
  const updatedAt = new Date().toISOString()
  const completedAt = status === 'Concluída' ? updatedAt : null
  const result = getDatabase()
    .prepare('UPDATE tasks SET status = ?, completed_at = ?, updated_at = ? WHERE id = ?')
    .run(status, completedAt, updatedAt, id)
  if (result.changes === 0) throw new Error('A tarefa não foi encontrada.')
  return getTask(id)
}

function getTask(id: string): Task {
  const task = getDatabase()
    .prepare(
      `SELECT id, title, status, position, created_at AS createdAt, updated_at AS updatedAt,
         completed_at AS completedAt,
         description, start_at AS startAt, due_at AS dueAt,
         estimated_seconds AS estimatedSeconds, priority
       FROM tasks WHERE id = ?`
    )
    .get(id) as Task | undefined
  if (!task) throw new Error('A tarefa não foi encontrada.')
  return task
}

function validateTaskTitle(title: unknown): string {
  if (typeof title !== 'string' || title.trim().length === 0) {
    throw new Error('O título da tarefa não pode ficar vazio.')
  }
  if (title.trim().length > 500) throw new Error('O título pode ter no máximo 500 caracteres.')
  return title.trim()
}

function validateDescription(description: unknown): string {
  if (typeof description !== 'string') throw new Error('A descrição deve ser um texto.')
  if (description.length > 10000)
    throw new Error('A descrição pode ter no máximo 10.000 caracteres.')
  return description
}

function validateDate(value: unknown, label: string): string | null {
  if (value === null || value === '') return null
  if (typeof value !== 'string') throw new Error(`A data de ${label} é inválida.`)
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) throw new Error(`A data de ${label} é inválida.`)
  return date.toISOString()
}

function validateEstimatedSeconds(value: unknown): number | null {
  if (value === null) return null
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new Error('A estimativa de duração é inválida.')
  }
  return value
}

function validatePriority(priority: unknown): TaskPriority | null {
  if (priority === null) return null
  if (
    priority !== 'Urgente' &&
    priority !== 'Alta' &&
    priority !== 'Normal' &&
    priority !== 'Baixa'
  ) {
    throw new Error('A prioridade selecionada é inválida.')
  }
  return priority
}

function validateTaskId(id: unknown): asserts id is string {
  if (typeof id !== 'string' || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id)) {
    throw new Error('Identificador de tarefa inválido.')
  }
}

function validateKey(key: string): void {
  if (typeof key !== 'string' || key.trim().length === 0 || key.length > 200) {
    throw new Error('A chave deve conter entre 1 e 200 caracteres.')
  }
}
