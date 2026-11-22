import { randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { app } from 'electron'
import { PREFERENCES_KEY, validatePreferences } from '../shared/preferences'
import {
  DEFAULT_TASK_STATUSES,
  MAX_TAGS,
  MAX_TAGS_PER_TASK,
  MAX_TASK_STATUSES,
  isLimitReached
} from '../shared/config'
import type {
  CreateTaskInput,
  Task,
  TaskPriority,
  TaskStatus,
  TaskStatusDefinition,
  TaskStatusInput,
  RecurrenceRule,
  Tag,
  TagInput,
  UpdateTaskInput
} from '../shared/task'

type Migration = { version: number; sql: string }

function sqlStringLiteral(value: string): string {
  return `'${value.replaceAll("'", "''")}'`
}

const defaultTaskStatusesSql = DEFAULT_TASK_STATUSES.map(
  (status) =>
    `(${sqlStringLiteral(status.name)}, ${sqlStringLiteral(status.color)}, ${status.position}, ${Number(status.isInitial)}, ${Number(status.isCompleted)}, ${Number(status.isCancelled)})`
).join(',\n      ')

const migrations: Migration[] = [
  {
    version: 1,
    sql: `CREATE TABLE app_settings (
      key TEXT PRIMARY KEY NOT NULL,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    );
    CREATE TABLE task_statuses (
      name TEXT PRIMARY KEY NOT NULL,
      color TEXT NOT NULL,
      position INTEGER NOT NULL,
      is_initial INTEGER NOT NULL DEFAULT 0,
      is_completed INTEGER NOT NULL DEFAULT 0,
      is_cancelled INTEGER NOT NULL DEFAULT 0
    );
    INSERT INTO task_statuses (name, color, position, is_initial, is_completed, is_cancelled)
      VALUES ${defaultTaskStatusesSql};

    CREATE TABLE tasks (
      id TEXT PRIMARY KEY NOT NULL,
      title TEXT NOT NULL CHECK (length(trim(title)) > 0),
      status TEXT NOT NULL,
      position INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      start_at TEXT,
      due_at TEXT,
      estimated_seconds INTEGER CHECK (estimated_seconds IS NULL OR estimated_seconds >= 0),
      priority TEXT CHECK (priority IS NULL OR priority IN ('Urgente', 'Alta', 'Normal', 'Baixa')),
      completed_at TEXT,
      parent_task_id TEXT REFERENCES tasks(id) ON DELETE CASCADE,
      complete_when_subtasks_complete INTEGER NOT NULL DEFAULT 0
        CHECK (complete_when_subtasks_complete IN (0, 1))
    );
    CREATE INDEX idx_tasks_position ON tasks(position, created_at);
    CREATE INDEX idx_tasks_parent ON tasks(parent_task_id, position, created_at);

    CREATE TABLE tags (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL COLLATE NOCASE UNIQUE CHECK (length(trim(name)) > 0),
      color TEXT NOT NULL CHECK (
        color GLOB '#[0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f]'
      )
    );
    CREATE TABLE task_tags (
      task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
      PRIMARY KEY (task_id, tag_id)
    );
    CREATE INDEX idx_task_tags_tag_id ON task_tags(tag_id);`
  },
  {
    version: 2,
    sql: `CREATE TABLE time_entries (
      id TEXT PRIMARY KEY NOT NULL,
      task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      started_at TEXT NOT NULL,
      ended_at TEXT,
      CHECK (ended_at IS NULL OR ended_at >= started_at)
    );
    CREATE INDEX idx_time_entries_task ON time_entries(task_id, started_at);
    CREATE UNIQUE INDEX idx_time_entries_single_active ON time_entries((1)) WHERE ended_at IS NULL;`
  },
  {
    version: 3,
    sql: `CREATE TABLE time_adjustments (
      id TEXT PRIMARY KEY NOT NULL,
      task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      seconds INTEGER NOT NULL CHECK (seconds <> 0),
      created_at TEXT NOT NULL
    );
    CREATE INDEX idx_time_adjustments_task ON time_adjustments(task_id, created_at);`
  },
  {
    version: 4,
    sql: `ALTER TABLE tasks ADD COLUMN recurrence_json TEXT;
      ALTER TABLE tasks ADD COLUMN recurrence_series_id TEXT;
      ALTER TABLE tasks ADD COLUMN occurrence_key TEXT;
      CREATE UNIQUE INDEX idx_tasks_recurrence_occurrence ON tasks(recurrence_series_id, occurrence_key)
        WHERE recurrence_series_id IS NOT NULL AND occurrence_key IS NOT NULL;`
  }
]

let database: DatabaseSync | null = null
let profileDatabasePath: string | null = null

export function selectDatabase(path: string | null): void {
  closeDatabase()
  profileDatabasePath = path
}

export function getDatabase(): DatabaseSync {
  if (database) return database

  const path = profileDatabasePath ?? join(app.getPath('userData'), 'data', 'guil.sqlite')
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
  if (key === PREFERENCES_KEY) value = validatePreferences(value)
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

export function getTimeTrackerState(): import('../shared/task').TimeTrackerState {
  const db = getDatabase()
  const active = db
    .prepare(
      'SELECT task_id AS taskId, started_at AS startedAt FROM time_entries WHERE ended_at IS NULL'
    )
    .get() as { taskId: string; startedAt: string } | undefined
  const rows = db
    .prepare(
      'SELECT task_id AS taskId, SUM(ROUND((julianday(ended_at) - julianday(started_at)) * 86400)) AS seconds FROM time_entries WHERE ended_at IS NOT NULL GROUP BY task_id'
    )
    .all() as { taskId: string; seconds: number }[]
  const adjustments = db
    .prepare(
      'SELECT task_id AS taskId, SUM(seconds) AS seconds FROM time_adjustments GROUP BY task_id'
    )
    .all() as { taskId: string; seconds: number }[]
  const totals = new Map<string, number>()
  rows.forEach((row) => totals.set(row.taskId, row.seconds ?? 0))
  adjustments.forEach((row) => totals.set(row.taskId, (totals.get(row.taskId) ?? 0) + row.seconds))
  return {
    active: active ?? null,
    totals: Object.fromEntries(totals)
  }
}

function validateSessionRange(input: import('../shared/task').TimeSessionInput): {
  startedAt: string
  endedAt: string
} {
  const started = new Date(input?.startedAt)
  const ended = new Date(input?.endedAt)
  if (!Number.isFinite(started.getTime()) || !Number.isFinite(ended.getTime()))
    throw new Error('Informe datas válidas para a sessão.')
  if (ended.getTime() <= started.getTime())
    throw new Error('O término deve ser posterior ao início.')
  return { startedAt: started.toISOString(), endedAt: ended.toISOString() }
}

export function listTimeSessions(taskId: string): import('../shared/task').TimeSession[] {
  validateTaskId(taskId)
  return getDatabase()
    .prepare(
      `SELECT id, task_id AS taskId, started_at AS startedAt, ended_at AS endedAt,
       ROUND((julianday(ended_at) - julianday(started_at)) * 86400) AS durationSeconds
       FROM time_entries WHERE task_id = ? AND ended_at IS NOT NULL
       ORDER BY started_at DESC, id DESC`
    )
    .all(taskId) as unknown as import('../shared/task').TimeSession[]
}

export function createTimeSession(
  taskId: string,
  input: import('../shared/task').TimeSessionInput
): import('../shared/task').TimeTrackerState {
  validateTaskId(taskId)
  const { startedAt, endedAt } = validateSessionRange(input)
  const db = getDatabase()
  if (!db.prepare('SELECT 1 FROM tasks WHERE id = ?').get(taskId))
    throw new Error('A tarefa não foi encontrada.')
  if (db.prepare('SELECT 1 FROM time_entries WHERE ended_at IS NULL').get())
    throw new Error('Pause o cronômetro antes de adicionar uma sessão.')
  db.prepare('INSERT INTO time_entries(id,task_id,started_at,ended_at) VALUES(?,?,?,?)').run(
    randomUUID(),
    taskId,
    startedAt,
    endedAt
  )
  return getTimeTrackerState()
}

export function updateTimeSession(
  id: string,
  input: import('../shared/task').TimeSessionInput
): import('../shared/task').TimeTrackerState {
  validateUuid(id, 'sessão')
  const { startedAt, endedAt } = validateSessionRange(input)
  const db = getDatabase()
  if (!db.prepare('SELECT 1 FROM time_entries WHERE id = ? AND ended_at IS NOT NULL').get(id))
    throw new Error('A sessão não foi encontrada ou ainda está em andamento.')
  if (db.prepare('SELECT 1 FROM time_entries WHERE ended_at IS NULL').get())
    throw new Error('Pause o cronômetro antes de editar uma sessão.')
  db.prepare('UPDATE time_entries SET started_at = ?, ended_at = ? WHERE id = ?').run(
    startedAt,
    endedAt,
    id
  )
  return getTimeTrackerState()
}

export function deleteTimeSession(id: string): import('../shared/task').TimeTrackerState {
  validateUuid(id, 'sessão')
  const db = getDatabase()
  if (db.prepare('SELECT 1 FROM time_entries WHERE ended_at IS NULL').get())
    throw new Error('Pause o cronômetro antes de excluir uma sessão.')
  const result = db
    .prepare('DELETE FROM time_entries WHERE id = ? AND ended_at IS NOT NULL')
    .run(id)
  if (!result.changes) throw new Error('A sessão não foi encontrada ou ainda está em andamento.')
  return getTimeTrackerState()
}

export function resetTaskTime(taskId: string): import('../shared/task').TimeTrackerState {
  validateTaskId(taskId)
  const db = getDatabase()
  if (!db.prepare('SELECT 1 FROM tasks WHERE id = ?').get(taskId))
    throw new Error('A tarefa não foi encontrada.')
  db.exec('BEGIN IMMEDIATE')
  try {
    db.prepare('DELETE FROM time_entries WHERE task_id = ?').run(taskId)
    db.prepare('DELETE FROM time_adjustments WHERE task_id = ?').run(taskId)
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
  return getTimeTrackerState()
}

export function startTaskTimer(taskId: string): import('../shared/task').TimeTrackerState {
  validateTaskId(taskId)
  const db = getDatabase()
  if (!db.prepare('SELECT 1 FROM tasks WHERE id=?').get(taskId))
    throw new Error('A tarefa não foi encontrada.')
  const now = new Date().toISOString()
  db.exec('BEGIN IMMEDIATE')
  try {
    db.prepare('UPDATE time_entries SET ended_at=? WHERE ended_at IS NULL').run(now)
    if (
      !db.prepare('SELECT 1 FROM time_entries WHERE task_id=? AND ended_at IS NULL').get(taskId)
    ) {
      db.prepare('INSERT INTO time_entries(id,task_id,started_at) VALUES(?,?,?)').run(
        randomUUID(),
        taskId,
        now
      )
    }
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
  return getTimeTrackerState()
}

export function pauseTaskTimer(
  taskId: string,
  endedAt?: string
): import('../shared/task').TimeTrackerState {
  validateTaskId(taskId)
  const endDate = endedAt === undefined ? new Date() : new Date(endedAt)
  if (!Number.isFinite(endDate.getTime()) || endDate.getTime() > Date.now())
    throw new Error('Informe um término válido que não esteja no futuro.')
  const db = getDatabase()
  const active = db
    .prepare(
      'SELECT started_at AS startedAt FROM time_entries WHERE task_id=? AND ended_at IS NULL'
    )
    .get(taskId) as { startedAt: string } | undefined
  if (active && endDate.getTime() <= new Date(active.startedAt).getTime())
    throw new Error('O término deve ser posterior ao início do rastreamento.')
  db.prepare('UPDATE time_entries SET ended_at=? WHERE task_id=? AND ended_at IS NULL').run(
    endDate.toISOString(),
    taskId
  )
  return getTimeTrackerState()
}

export function listTasks(): Task[] {
  const tasks = getDatabase()
    .prepare(
      `SELECT id, title, status, position, created_at AS createdAt, updated_at AS updatedAt,
              completed_at AS completedAt,
              description, start_at AS startAt, due_at AS dueAt,
              estimated_seconds AS estimatedSeconds, priority,
              complete_when_subtasks_complete AS completeWhenSubtasksComplete,
              recurrence_json AS recurrence, recurrence_series_id AS recurrenceSeriesId
       FROM tasks WHERE parent_task_id IS NULL ORDER BY position ASC, created_at ASC, id ASC`
    )
    .all() as unknown as Omit<Task, 'tags'>[]
  return attachSubtasks(attachTags(tasks).map(parseTaskRecurrence))
}

function parseTaskRecurrence(task: Task): Task {
  const raw = task.recurrence as unknown
  let recurrence: RecurrenceRule | null = null
  if (typeof raw === 'string') {
    try { recurrence = JSON.parse(raw) as RecurrenceRule } catch { recurrence = null }
  } else if (raw && typeof raw === 'object') recurrence = raw as RecurrenceRule
  return { ...task, recurrence }
}

export function listTags(): Tag[] {
  return getDatabase()
    .prepare('SELECT id, name, color FROM tags ORDER BY name COLLATE NOCASE')
    .all() as unknown as Tag[]
}

export function saveTag(input: TagInput, id?: string): Tag[] {
  const name = validateTagName(input?.name)
  const color = validateTagColor(input?.color)
  const db = getDatabase()
  const tagId = id ?? randomUUID()
  if (id) validateUuid(id, 'tag')
  const tagCount = (db.prepare('SELECT COUNT(*) AS count FROM tags').get() as { count: number })
    .count
  if (!id && isLimitReached(MAX_TAGS, tagCount)) {
    throw new Error(`O limite de ${MAX_TAGS} tags foi atingido.`)
  }
  try {
    db.prepare(
      'INSERT INTO tags(id,name,color) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,color=excluded.color'
    ).run(tagId, name, color)
  } catch (error) {
    if (error instanceof Error && error.message.toLowerCase().includes('unique'))
      throw new Error('Já existe uma tag com esse nome.', { cause: error })
    throw error
  }
  return listTags()
}

export function deleteTag(id: string): Tag[] {
  validateUuid(id, 'tag')
  getDatabase().prepare('DELETE FROM tags WHERE id=?').run(id)
  return listTags()
}

function validateTagIds(value: unknown): string[] {
  if (!Array.isArray(value) || value.some((id) => typeof id !== 'string'))
    throw new Error('A seleção de tags é inválida.')
  const ids = [...new Set(value as string[])]
  if (MAX_TAGS_PER_TASK > 0 && ids.length > MAX_TAGS_PER_TASK) {
    throw new Error(`Uma tarefa pode ter no máximo ${MAX_TAGS_PER_TASK} tags.`)
  }
  ids.forEach((id) => validateUuid(id, 'tag'))
  const count = ids.length
    ? (
        getDatabase()
          .prepare(
            `SELECT COUNT(*) AS count FROM tags WHERE id IN (${ids.map(() => '?').join(',')})`
          )
          .get(...ids) as { count: number }
      ).count
    : 0
  if (count !== ids.length) throw new Error('Uma ou mais tags não existem.')
  return ids
}

function replaceTaskTags(taskId: string, tagIds: string[]): void {
  const db = getDatabase()
  db.prepare('DELETE FROM task_tags WHERE task_id=?').run(taskId)
  const insert = db.prepare('INSERT INTO task_tags(task_id,tag_id) VALUES(?,?)')
  tagIds.forEach((id) => insert.run(taskId, id))
}

export function setTaskTags(taskId: string, tagIds: string[]): Task {
  validateTaskId(taskId)
  const ids = validateTagIds(tagIds)
  const db = getDatabase()
  db.exec('BEGIN')
  try {
    replaceTaskTags(taskId, ids)
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
  return getTask(taskId)
}

export function listTaskStatuses(): TaskStatusDefinition[] {
  return getDatabase()
    .prepare(
      `SELECT name, color, position, is_initial AS isInitial,
    is_completed AS isCompleted, is_cancelled AS isCancelled FROM task_statuses ORDER BY position`
    )
    .all()
    .map((row) => ({
      ...row,
      isInitial: Boolean(row.isInitial),
      isCompleted: Boolean(row.isCompleted),
      isCancelled: Boolean(row.isCancelled)
    })) as TaskStatusDefinition[]
}

export function saveTaskStatus(
  input: TaskStatusInput,
  previousName?: string
): TaskStatusDefinition[] {
  const name = typeof input?.name === 'string' ? input.name.trim() : ''
  const color = typeof input?.color === 'string' ? input.color : ''
  if (!name || name.length > 40) throw new Error('O status deve ter entre 1 e 40 caracteres.')
  if (!/^#[0-9a-f]{6}$/i.test(color)) throw new Error('Selecione uma cor válida.')
  const db = getDatabase()
  const current = listTaskStatuses()
  const old = previousName ? current.find((status) => status.name === previousName) : undefined
  if (previousName && !old) throw new Error('O status não foi encontrado.')
  if (!old && isLimitReached(MAX_TASK_STATUSES, current.length)) {
    throw new Error(`O limite de ${MAX_TASK_STATUSES} status foi atingido.`)
  }
  if (
    name !== previousName &&
    current.some((status) => status.name.toLocaleLowerCase() === name.toLocaleLowerCase())
  )
    throw new Error('Já existe um status com esse nome.')
  const position = Number.isInteger(input.position)
    ? Math.max(0, Math.min(input.position!, current.length))
    : (old?.position ?? current.length)
  const initial = input.isInitial ?? old?.isInitial ?? false
  const completed = input.isCompleted ?? old?.isCompleted ?? false
  const cancelled = input.isCancelled ?? old?.isCancelled ?? false
  if ([initial, completed, cancelled].filter(Boolean).length > 1)
    throw new Error('Um status só pode ter uma função especial.')
  if (
    !initial &&
    old?.isInitial &&
    !current.some((item) => item.name !== old.name && item.isInitial)
  )
    throw new Error('Defina outro status inicial antes de remover essa função.')
  if (
    !completed &&
    old?.isCompleted &&
    !current.some((item) => item.name !== old.name && item.isCompleted)
  )
    throw new Error('Defina outro status de conclusão antes de remover essa função.')
  if (
    !cancelled &&
    old?.isCancelled &&
    !current.some((item) => item.name !== old.name && item.isCancelled)
  )
    throw new Error('Defina outro status de cancelamento antes de remover essa função.')
  if (old && old.name !== name) {
    db.prepare('UPDATE tasks SET status=? WHERE status=?').run(name, old.name)
    db.prepare('DELETE FROM task_statuses WHERE name=?').run(old.name)
  }
  db.prepare(
    `INSERT INTO task_statuses(name,color,position,is_initial,is_completed,is_cancelled) VALUES(?,?,?,?,?,?)
    ON CONFLICT(name) DO UPDATE SET color=excluded.color,position=excluded.position,is_initial=excluded.is_initial,
    is_completed=excluded.is_completed,is_cancelled=excluded.is_cancelled`
  ).run(name, color, position, +initial, +completed, +cancelled)
  if (initial) db.prepare('UPDATE task_statuses SET is_initial=0 WHERE name<>?').run(name)
  if (completed) db.prepare('UPDATE task_statuses SET is_completed=0 WHERE name<>?').run(name)
  if (cancelled) db.prepare('UPDATE task_statuses SET is_cancelled=0 WHERE name<>?').run(name)
  const ordered = listTaskStatuses().filter((status) => status.name !== name)
  ordered.splice(
    Math.min(position, ordered.length),
    0,
    listTaskStatuses().find((status) => status.name === name)!
  )
  const updatePosition = db.prepare('UPDATE task_statuses SET position=? WHERE name=?')
  ordered.forEach((status, index) => updatePosition.run(index, status.name))
  return listTaskStatuses()
}

export function deleteTaskStatus(name: string, replacement: string): TaskStatusDefinition[] {
  const db = getDatabase()
  const status = listTaskStatuses().find((item) => item.name === name)
  if (!status) throw new Error('O status não foi encontrado.')
  if (name === replacement || !listTaskStatuses().some((item) => item.name === replacement))
    throw new Error('Escolha outro status existente para receber as tarefas.')
  if (status.isInitial || status.isCompleted || status.isCancelled)
    throw new Error('Defina outra função especial antes de excluir este status.')
  db.exec('BEGIN')
  try {
    db.prepare('UPDATE tasks SET status=? WHERE status=?').run(replacement, name)
    db.prepare('DELETE FROM task_statuses WHERE name=?').run(name)
    db.prepare('UPDATE task_statuses SET position=position-1 WHERE position>?').run(status.position)
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
  return listTaskStatuses()
}

export function resetTaskStatuses(): TaskStatusDefinition[] {
  const db = getDatabase()
  const current = listTaskStatuses()
  if (current.length === 0) throw new Error('N\u00e3o h\u00e1 status para restaurar.')

  const initialName = DEFAULT_TASK_STATUSES.find((status) => status.isInitial)!.name
  const completedName = DEFAULT_TASK_STATUSES.find((status) => status.isCompleted)!.name
  const cancelledName = DEFAULT_TASK_STATUSES.find((status) => status.isCancelled)!.name
  const defaultNames = DEFAULT_TASK_STATUSES.map((status) => status.name)
  const mappings = current.map((status) => {
    const target = status.isCompleted
      ? completedName
      : status.isCancelled
        ? cancelledName
        : status.isInitial
          ? initialName
          : defaultNames.includes(status.name)
            ? status.name
            : initialName
    return [status.name, target]
  })
  const statusCase = `CASE status ${mappings.map(() => 'WHEN ? THEN ?').join(' ')} ELSE ${sqlStringLiteral(initialName)} END`
  const defaults = DEFAULT_TASK_STATUSES.map(
    (status) =>
      [
        status.name,
        status.color,
        status.position,
        Number(status.isInitial),
        Number(status.isCompleted),
        Number(status.isCancelled)
      ] as const
  )

  db.exec('BEGIN')
  try {
    db.prepare(
      `UPDATE tasks SET status=${statusCase},
       completed_at=CASE WHEN (${statusCase})=? THEN completed_at ELSE NULL END,
       updated_at=?`
    ).run(...mappings.flat(), ...mappings.flat(), completedName, new Date().toISOString())
    db.exec('DELETE FROM task_statuses')
    const insert =
      db.prepare(`INSERT INTO task_statuses(name,color,position,is_initial,is_completed,is_cancelled)
      VALUES(?,?,?,?,?,?)`)
    defaults.forEach((status) => insert.run(...status))
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
  return listTaskStatuses()
}

export function createTask(input: CreateTaskInput): Task {
  const title = validateTaskTitle(input?.title)
  const description = input.description === undefined ? '' : validateDescription(input.description)
  const startAt = input.startAt == null ? null : validateDate(input.startAt, 'início')
  const dueAt = input.dueAt == null ? null : validateDate(input.dueAt, 'prazo')
  const priority = input.priority == null ? null : validatePriority(input.priority)
  const recurrence = input.recurrence == null ? null : validateRecurrence(input.recurrence)
  if (startAt && dueAt && startAt > dueAt) throw new Error('O prazo deve ser posterior ao início.')
  const connection = getDatabase()
  const parentTaskId = input?.parentTaskId === undefined ? null : input.parentTaskId
  if (parentTaskId) {
    validateTaskId(parentTaskId)
    const parent = connection
      .prepare('SELECT parent_task_id AS parentTaskId FROM tasks WHERE id=?')
      .get(parentTaskId) as { parentTaskId: string | null } | undefined
    if (!parent) throw new Error('A tarefa principal não foi encontrada.')
    if (parent.parentTaskId) throw new Error('Subtarefas não podem conter outras subtarefas.')
  }
  const position = (
    connection
      .prepare(
        'SELECT COALESCE(MAX(position), -1) + 1 AS next FROM tasks WHERE parent_task_id IS ?'
      )
      .get(parentTaskId) as {
      next: number
    }
  ).next
  const now = new Date().toISOString()
  const task: Task = {
    id: randomUUID(),
    title,
    status: listTaskStatuses().find((item) => item.isInitial)?.name ?? 'Pendente',
    position,
    createdAt: now,
    updatedAt: now,
    completedAt: null,
    description,
    startAt,
    dueAt,
    estimatedSeconds: null,
    priority,
    completeWhenSubtasksComplete: false,
    recurrence,
    recurrenceSeriesId: recurrence ? randomUUID() : null,
    tags: [],
    subtasks: [],
    subtaskProgress: { completed: 0, total: 0 }
  }
  connection
    .prepare(
      `INSERT INTO tasks (id, title, status, position, created_at, updated_at, parent_task_id, description, start_at, due_at, priority, recurrence_json, recurrence_series_id, occurrence_key)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      task.id,
      task.title,
      task.status,
      task.position,
      task.createdAt,
      task.updatedAt,
      parentTaskId,
      task.description,
      task.startAt,
      task.dueAt,
      task.priority,
      recurrence ? JSON.stringify(recurrence) : null,
      task.recurrenceSeriesId,
      recurrence ? occurrenceKey(dueAt ?? startAt ?? now) : null
    )
  return parentTaskId ? getTask(parentTaskId) : getTask(task.id)
}

export function updateTask(id: string, input: UpdateTaskInput): Task {
  validateTaskId(id)
  const title = validateTaskTitle(input?.title)
  const currentTask = getTask(id)
  if (input.status !== undefined && !listTaskStatuses().some((item) => item.name === input.status))
    throw new Error('O status selecionado não existe.')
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
  const tagIds = input.tagIds === undefined ? undefined : validateTagIds(input.tagIds)
  const recurrence = input.recurrence === undefined ? currentTask.recurrence : input.recurrence === null ? null : validateRecurrence(input.recurrence)
  const updatedAt = new Date().toISOString()
  const db = getDatabase()
  db.exec('BEGIN')
  try {
    const result = db
      .prepare(
        `UPDATE tasks SET title = ?, description = ?, start_at = ?, due_at = ?,
       estimated_seconds = ?, priority = ?, complete_when_subtasks_complete = ?, recurrence_json = ?, recurrence_series_id = ?, updated_at = ? WHERE id = ?`
      )
      .run(
        title,
        description,
        startAt,
        dueAt,
        estimatedSeconds,
        priority,
        input.completeWhenSubtasksComplete === undefined
          ? Number(currentTask.completeWhenSubtasksComplete)
          : Number(validateAutoCompleteSetting(input.completeWhenSubtasksComplete)),
        recurrence ? JSON.stringify(recurrence) : null,
        recurrence ? ((getDatabase().prepare('SELECT recurrence_series_id AS id FROM tasks WHERE id=?').get(id) as {id:string|null}).id ?? randomUUID()) : null,
        updatedAt,
        id
      )
    if (result.changes === 0) throw new Error('A tarefa não foi encontrada.')
    if (tagIds !== undefined) replaceTaskTags(id, tagIds)
    if (currentTask.recurrenceSeriesId && input.recurrenceScope === 'future') {
      db.prepare(`UPDATE tasks SET title=?,description=?,start_at=?,due_at=?,estimated_seconds=?,priority=?,recurrence_json=?,updated_at=?
        WHERE recurrence_series_id=? AND occurrence_key>? AND completed_at IS NULL`)
        .run(title, description, startAt, dueAt, estimatedSeconds, priority,
          recurrence ? JSON.stringify(recurrence) : null, updatedAt, currentTask.recurrenceSeriesId,
          occurrenceKey(currentTask.dueAt ?? currentTask.startAt ?? currentTask.createdAt))
    }
    if (input.status !== undefined && input.status !== currentTask.status)
      updateStatus(id, input.status)
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
  return getTask(id)
}

export function setTaskStatus(id: string, status: TaskStatus): Task {
  validateTaskId(id)
  if (!listTaskStatuses().some((item) => item.name === status))
    throw new Error('O status selecionado não existe.')
  return updateStatus(id, status)
}

export function completeTask(id: string): Task {
  validateTaskId(id)
  const status = listTaskStatuses().find((item) => item.isCompleted)
  if (!status) throw new Error('Defina um status de conclusão nas configurações.')
  const db = getDatabase()
  const task = getTask(id)
  db.exec('BEGIN IMMEDIATE')
  try {
    const fresh = db.prepare('SELECT status, recurrence_json AS recurrence, recurrence_series_id AS seriesId, occurrence_key AS occurrenceKey, parent_task_id AS parentId FROM tasks WHERE id=?').get(id) as {status:string;recurrence:string|null;seriesId:string|null;occurrenceKey:string|null;parentId:string|null}
    const alreadyCompleted = listTaskStatuses().some((item) => item.name === fresh.status && item.isCompleted)
    updateStatus(id, status.name)
    if (!alreadyCompleted && fresh.recurrence && fresh.seriesId && !fresh.parentId) {
      const rule = validateRecurrence(JSON.parse(fresh.recurrence))
      if (rule.active) createNextOccurrence(task, rule, fresh.seriesId, fresh.occurrenceKey)
    }
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
  return getTask(id)
}

export function endRecurrence(id: string): Task {
  validateTaskId(id)
  const db = getDatabase()
  const row = db.prepare('SELECT recurrence_series_id AS seriesId FROM tasks WHERE id=?').get(id) as {seriesId:string|null}|undefined
  if (!row) throw new Error('A tarefa não foi encontrada.')
  if (row.seriesId) db.prepare("UPDATE tasks SET recurrence_json = json_set(recurrence_json, '$.active', 0) WHERE recurrence_series_id = ? AND recurrence_json IS NOT NULL").run(row.seriesId)
  return getTask(id)
}

function validateRecurrence(value: unknown): RecurrenceRule {
  const rule = value as RecurrenceRule
  if (!rule || !['daily','weekdays','weekly','monthly','interval'].includes(rule.frequency)) throw new Error('Regra de recorrência inválida.')
  const interval = rule.frequency === 'interval' ? rule.interval : Math.max(1, rule.interval || 1)
  if (!Number.isInteger(interval) || interval < 1 || interval > 365) throw new Error('O intervalo deve estar entre 1 e 365.')
  const weekdays = Array.isArray(rule.weekdays) ? [...new Set(rule.weekdays)] : []
  if (weekdays.some((day) => !Number.isInteger(day) || day < 0 || day > 6)) throw new Error('Selecione dias da semana válidos.')
  const endDate = rule.endDate || null
  if (endDate && !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) throw new Error('Data final inválida.')
  if (rule.frequency === 'weekly' && !weekdays.length) throw new Error('Selecione ao menos um dia da semana.')
  const dayOfMonth = rule.dayOfMonth == null ? null : Number(rule.dayOfMonth)
  if (dayOfMonth !== null && (!Number.isInteger(dayOfMonth) || dayOfMonth < 1 || dayOfMonth > 31)) throw new Error('Dia do mês inválido.')
  return { frequency: rule.frequency, interval, weekdays, dayOfMonth, endDate, active: rule.active !== false }
}

function occurrenceKey(value: string): string { return value.slice(0, 10) }
function createNextOccurrence(task: Task, rule: RecurrenceRule, seriesId: string, previousKey: string|null): void {
  let date = new Date(task.dueAt ?? task.startAt ?? task.createdAt)
  const persistentRule = { ...rule, dayOfMonth: rule.dayOfMonth ?? date.getDate() }
  if (previousKey && occurrenceKey(date.toISOString()) < previousKey) date = new Date(`${previousKey}T12:00:00`)
  const originalDay = persistentRule.dayOfMonth!
  const sourceDate = new Date(date)
  for (let tries = 0; tries < 3700; tries++) {
    if (rule.frequency === 'daily') date.setDate(date.getDate() + rule.interval)
    else if (rule.frequency === 'weekdays') { do { date.setDate(date.getDate() + 1) } while (date.getDay() === 0 || date.getDay() === 6) }
    else if (rule.frequency === 'weekly') { do { date.setDate(date.getDate() + 1) } while (!rule.weekdays.includes(date.getDay())) }
    else if (rule.frequency === 'monthly') { date.setDate(1); date.setMonth(date.getMonth() + rule.interval); date.setDate(Math.min(originalDay, new Date(date.getFullYear(), date.getMonth()+1, 0).getDate())) }
    else date.setDate(date.getDate() + rule.interval)
    const key = occurrenceKey(date.toISOString())
    if (rule.endDate && key > rule.endDate) return
    if (key === previousKey) continue
    const db = getDatabase()
    const position = (db.prepare('SELECT COALESCE(MAX(position),-1)+1 AS next FROM tasks WHERE parent_task_id IS NULL').get() as {next:number}).next
    const now = new Date().toISOString()
    const startAt = task.startAt ? new Date(new Date(task.startAt).getTime() + (date.getTime() - new Date(task.dueAt ?? task.startAt ?? task.createdAt).getTime())).toISOString() : null
    const dueAt = task.dueAt ? new Date(date.getFullYear(), date.getMonth(), date.getDate(), sourceDate.getHours(), sourceDate.getMinutes(), sourceDate.getSeconds(), sourceDate.getMilliseconds()).toISOString() : null
    db.prepare(`INSERT OR IGNORE INTO tasks(id,title,status,position,created_at,updated_at,description,start_at,due_at,estimated_seconds,priority,complete_when_subtasks_complete,recurrence_json,recurrence_series_id,occurrence_key)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(randomUUID(),task.title,listTaskStatuses().find(s=>s.isInitial)?.name ?? 'Pendente',position,now,now,task.description,startAt,dueAt,task.estimatedSeconds,task.priority,Number(task.completeWhenSubtasksComplete),JSON.stringify(persistentRule),seriesId,key)
    return
  }
}

export function reopenTask(id: string): Task {
  validateTaskId(id)
  const status = listTaskStatuses().find((item) => item.isInitial)
  if (!status) throw new Error('Defina o status inicial nas configurações.')
  return updateStatus(id, status.name)
}

export function cancelTask(id: string): Task {
  validateTaskId(id)
  const status = listTaskStatuses().find((item) => item.isCancelled)
  if (!status) throw new Error('Defina um status de cancelamento nas configurações.')
  return updateStatus(id, status.name)
}

export function deleteTask(id: string): boolean {
  validateTaskId(id)
  return getDatabase().prepare('DELETE FROM tasks WHERE id = ?').run(id).changes > 0
}

function updateStatus(id: string, status: TaskStatus): Task {
  validateTaskId(id)
  const updatedAt = new Date().toISOString()
  const completedAt = listTaskStatuses().find((item) => item.name === status)?.isCompleted
    ? updatedAt
    : null
  const result = getDatabase()
    .prepare('UPDATE tasks SET status = ?, completed_at = ?, updated_at = ? WHERE id = ?')
    .run(status, completedAt, updatedAt, id)
  if (result.changes === 0) throw new Error('A tarefa não foi encontrada.')
  const completionStatus = listTaskStatuses().find((item) => item.isCompleted)
  if (completionStatus?.name === status) {
    const db = getDatabase()
    const child = db
      .prepare('SELECT parent_task_id AS parentTaskId FROM tasks WHERE id=?')
      .get(id) as { parentTaskId: string | null } | undefined
    if (child?.parentTaskId) {
      const parent = db
        .prepare(
          `SELECT status, complete_when_subtasks_complete AS autoComplete
        FROM tasks WHERE id=?`
        )
        .get(child.parentTaskId) as { status: string; autoComplete: number } | undefined
      if (parent?.autoComplete) {
        const remaining = (
          db
            .prepare(
              `SELECT COUNT(*) AS count FROM tasks
          WHERE parent_task_id=? AND status<>?`
            )
            .get(child.parentTaskId, completionStatus.name) as { count: number }
        ).count
        const parentStatus = listTaskStatuses().find((item) => item.name === parent.status)
        if (remaining === 0 && !parentStatus?.isCompleted && !parentStatus?.isCancelled) {
          db.prepare('UPDATE tasks SET status=?, completed_at=?, updated_at=? WHERE id=?').run(
            completionStatus.name,
            updatedAt,
            updatedAt,
            child.parentTaskId
          )
        }
      }
    }
  }
  return getTask(id)
}

function getTask(id: string): Task {
  const task = getDatabase()
    .prepare(
      `SELECT id, title, status, position, created_at AS createdAt, updated_at AS updatedAt,
         completed_at AS completedAt,
         description, start_at AS startAt, due_at AS dueAt,
         estimated_seconds AS estimatedSeconds, priority,
         complete_when_subtasks_complete AS completeWhenSubtasksComplete,
         recurrence_json AS recurrence, recurrence_series_id AS recurrenceSeriesId
       FROM tasks WHERE id = ?`
    )
    .get(id) as Task | undefined
  if (!task) throw new Error('A tarefa não foi encontrada.')
  const base = parseTaskRecurrence({
    ...task,
    completeWhenSubtasksComplete: Boolean(task.completeWhenSubtasksComplete),
    tags: readTaskTags(id),
    subtasks: [],
    subtaskProgress: { completed: 0, total: 0 }
  })
  const isSubtask = Boolean(
    (
      getDatabase().prepare('SELECT parent_task_id FROM tasks WHERE id=?').get(id) as {
        parent_task_id: string | null
      }
    ).parent_task_id
  )
  return isSubtask ? base : attachSubtasks([base])[0]
}

function attachSubtasks(tasks: Task[]): Task[] {
  if (!tasks.length) return tasks
  const ids = tasks.map((task) => task.id)
  const rows = getDatabase()
    .prepare(
      `SELECT id, title, status, position, created_at AS createdAt, updated_at AS updatedAt,
    completed_at AS completedAt, description, start_at AS startAt, due_at AS dueAt,
    estimated_seconds AS estimatedSeconds, priority,
    complete_when_subtasks_complete AS completeWhenSubtasksComplete,
    recurrence_json AS recurrence, recurrence_series_id AS recurrenceSeriesId,
    parent_task_id AS parentTaskId
    FROM tasks WHERE parent_task_id IN (${ids.map(() => '?').join(',')}) ORDER BY position, created_at, id`
    )
    .all(...ids) as unknown as (Omit<Task, 'tags' | 'subtasks' | 'subtaskProgress'> & {
    parentTaskId: string
  })[]
  const withTags = attachTags(rows as unknown as Omit<Task, 'tags'>[]) as (Task & {
    parentTaskId: string
  })[]
  const byParent = new Map<string, Task[]>()
  for (const subtask of withTags) {
    const list = byParent.get(subtask.parentTaskId) ?? []
    list.push({ ...subtask, subtasks: [], subtaskProgress: { completed: 0, total: 0 } })
    byParent.set(subtask.parentTaskId, list)
  }
  return tasks.map((task) => {
    const subtasks = byParent.get(task.id) ?? []
    const completed = subtasks.filter(
      (item) => listTaskStatuses().find((status) => status.name === item.status)?.isCompleted
    ).length
    return { ...task, subtasks, subtaskProgress: { completed, total: subtasks.length } }
  })
}

function attachTags(tasks: Omit<Task, 'tags'>[]): Task[] {
  if (!tasks.length) return []
  const tagRows = getDatabase()
    .prepare(
      `SELECT task_tags.task_id AS taskId, tags.id, tags.name, tags.color
    FROM task_tags JOIN tags ON tags.id=task_tags.tag_id ORDER BY tags.name COLLATE NOCASE`
    )
    .all() as unknown as (Tag & { taskId: string })[]
  const byTask = new Map<string, Tag[]>()
  for (const row of tagRows) {
    const list = byTask.get(row.taskId) ?? []
    list.push({ id: row.id, name: row.name, color: row.color })
    byTask.set(row.taskId, list)
  }
  return tasks.map((task) => ({
    ...task,
    completeWhenSubtasksComplete: Boolean(task.completeWhenSubtasksComplete),
    tags: byTask.get(task.id) ?? []
  }))
}

function readTaskTags(taskId: string): Tag[] {
  return getDatabase()
    .prepare(
      `SELECT tags.id, tags.name, tags.color FROM task_tags
    JOIN tags ON tags.id=task_tags.tag_id WHERE task_tags.task_id=? ORDER BY tags.name COLLATE NOCASE`
    )
    .all(taskId) as unknown as Tag[]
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

function validateAutoCompleteSetting(value: unknown): boolean {
  if (typeof value !== 'boolean') throw new Error('A opção de conclusão automática é inválida.')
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

function validateTagName(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 40)
    throw new Error('O nome da tag deve ter entre 1 e 40 caracteres.')
  return value.trim()
}

function validateTagColor(value: unknown): string {
  if (typeof value !== 'string' || !/^#[0-9a-f]{6}$/i.test(value))
    throw new Error('Selecione uma cor válida para a tag.')
  return value.toLowerCase()
}

function validateUuid(id: unknown, label: string): asserts id is string {
  if (typeof id !== 'string' || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id))
    throw new Error(`Identificador de ${label} inválido.`)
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
