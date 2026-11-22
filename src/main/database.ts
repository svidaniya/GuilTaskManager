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
  Tag,
  TagInput,
  UpdateTaskInput,
  TaskTemplate,
  TaskTemplateContent,
  TaskTemplateSubtask,
  SaveTaskTemplateInput,
  TaskRoutine,
  RoutineItem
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
    version: 5,
    sql: `CREATE TABLE task_templates (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL COLLATE NOCASE UNIQUE CHECK (length(trim(name)) BETWEEN 1 AND 200),
      title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 500),
      description TEXT NOT NULL DEFAULT '',
      priority TEXT CHECK (priority IS NULL OR priority IN ('Urgente', 'Alta', 'Normal', 'Baixa')),
      estimated_seconds INTEGER CHECK (estimated_seconds IS NULL OR estimated_seconds >= 0),
      tag_ids_json TEXT NOT NULL,
      subtasks_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX idx_task_templates_name ON task_templates(name COLLATE NOCASE);`
  },
  {
    version: 6,
    sql: `UPDATE task_templates
      SET subtasks_json = COALESCE((
        SELECT json_group_array(json_object('title', json_extract(item.value, '$.title')))
        FROM json_each(task_templates.subtasks_json) AS item
      ), '[]');`
  },
  {
    version: 7,
    sql: `ALTER TABLE task_templates ADD COLUMN start_offset_days INTEGER;
    ALTER TABLE task_templates ADD COLUMN start_time TEXT;
    ALTER TABLE task_templates ADD COLUMN due_offset_days INTEGER;
    ALTER TABLE task_templates ADD COLUMN due_time TEXT;`
  },
  {
    version: 8,
    sql: `ALTER TABLE task_templates ADD COLUMN start_offset_minutes INTEGER;
    ALTER TABLE task_templates ADD COLUMN due_offset_minutes INTEGER;
    UPDATE task_templates SET start_offset_minutes = start_offset_days * 1440
      WHERE start_offset_days IS NOT NULL;
    UPDATE task_templates SET due_offset_minutes = due_offset_days * 1440
      WHERE due_offset_days IS NOT NULL;`
  },
  {
    version: 9,
    sql: `ALTER TABLE task_templates ADD COLUMN start_schedule_mode TEXT;
    ALTER TABLE task_templates ADD COLUMN start_day_offset INTEGER;
    ALTER TABLE task_templates ADD COLUMN start_fixed_time TEXT;
    ALTER TABLE task_templates ADD COLUMN start_elapsed_minutes INTEGER;
    ALTER TABLE task_templates ADD COLUMN due_schedule_mode TEXT;
    ALTER TABLE task_templates ADD COLUMN due_day_offset INTEGER;
    ALTER TABLE task_templates ADD COLUMN due_fixed_time TEXT;
    ALTER TABLE task_templates ADD COLUMN due_elapsed_minutes INTEGER;
    UPDATE task_templates SET
      start_schedule_mode = CASE
        WHEN start_offset_days IS NOT NULL AND start_time IS NOT NULL THEN 'fixed'
        WHEN start_offset_minutes IS NOT NULL THEN 'after' ELSE NULL END,
      start_day_offset = CASE
        WHEN start_offset_days IS NOT NULL AND start_time IS NOT NULL THEN start_offset_days
        WHEN start_offset_minutes IS NOT NULL THEN CAST(start_offset_minutes / 1440 AS INTEGER)
        ELSE NULL END,
      start_fixed_time = CASE
        WHEN start_offset_days IS NOT NULL AND start_time IS NOT NULL THEN start_time
        ELSE NULL END,
      start_elapsed_minutes = CASE
        WHEN start_offset_minutes IS NOT NULL AND NOT (start_offset_days IS NOT NULL AND start_time IS NOT NULL)
          THEN start_offset_minutes % 1440 ELSE NULL END,
      due_schedule_mode = CASE
        WHEN due_offset_days IS NOT NULL AND due_time IS NOT NULL THEN 'fixed'
        WHEN due_offset_minutes IS NOT NULL THEN 'after' ELSE NULL END,
      due_day_offset = CASE
        WHEN due_offset_days IS NOT NULL AND due_time IS NOT NULL THEN due_offset_days
        WHEN due_offset_minutes IS NOT NULL THEN CAST(due_offset_minutes / 1440 AS INTEGER)
        ELSE NULL END,
      due_fixed_time = CASE
        WHEN due_offset_days IS NOT NULL AND due_time IS NOT NULL THEN due_time
        ELSE NULL END,
      due_elapsed_minutes = CASE
        WHEN due_offset_minutes IS NOT NULL AND NOT (due_offset_days IS NOT NULL AND due_time IS NOT NULL)
          THEN due_offset_minutes % 1440 ELSE NULL END;`
  },
  {
    version: 10,
    sql: `CREATE TABLE task_routines (
      id TEXT PRIMARY KEY NOT NULL,
      data_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );`
  },
  {
    version: 11,
    sql: `CREATE TABLE routine_executions (
      item_id TEXT NOT NULL,
      occurrence_at TEXT NOT NULL,
      task_id TEXT REFERENCES tasks(id) ON DELETE SET NULL,
      error TEXT,
      completed_at TEXT,
      PRIMARY KEY (item_id, occurrence_at)
    );
    CREATE INDEX idx_routine_executions_occurrence ON routine_executions(occurrence_at);`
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
              complete_when_subtasks_complete AS completeWhenSubtasksComplete
       FROM tasks WHERE parent_task_id IS NULL ORDER BY position ASC, created_at ASC, id ASC`
    )
    .all() as unknown as Omit<Task, 'tags'>[]
  return attachSubtasks(attachTags(tasks))
}

export function listTaskTemplates(): TaskTemplate[] {
  const rows = getDatabase()
    .prepare(
      `SELECT id, name, title, description, priority, estimated_seconds AS estimatedSeconds,
              tag_ids_json AS tagIdsJson, subtasks_json AS subtasksJson,
              start_schedule_mode AS startScheduleMode,
              start_day_offset AS startDayOffset, start_fixed_time AS startFixedTime,
              start_elapsed_minutes AS startElapsedMinutes,
              due_schedule_mode AS dueScheduleMode,
              due_day_offset AS dueDayOffset, due_fixed_time AS dueFixedTime,
              due_elapsed_minutes AS dueElapsedMinutes,
              created_at AS createdAt, updated_at AS updatedAt
       FROM task_templates ORDER BY name COLLATE NOCASE, id`
    )
    .all() as unknown as (Omit<TaskTemplate, 'tagIds' | 'subtasks'> & {
    tagIdsJson: string
    subtasksJson: string
  })[]
  return rows.map(({ tagIdsJson, subtasksJson, ...row }) => ({
    ...row,
    tagIds: JSON.parse(tagIdsJson) as string[],
    subtasks: JSON.parse(subtasksJson) as TaskTemplateSubtask[]
  }))
}

export function saveTaskTemplate(input: SaveTaskTemplateInput, id?: string): TaskTemplate {
  const name = validateTemplateName(input?.name)
  const content = validateTaskTemplateContent(input?.content)
  const db = getDatabase()
  const templateId = id ?? randomUUID()
  if (id) validateUuid(id, 'modelo')
  const current = id
    ? (db.prepare('SELECT created_at AS createdAt FROM task_templates WHERE id=?').get(id) as
        { createdAt: string } | undefined)
    : undefined
  if (id && !current) throw new Error('O modelo não foi encontrado.')
  const now = new Date().toISOString()
  try {
    db.prepare(
      `INSERT INTO task_templates
       (id, name, title, description, priority, estimated_seconds, tag_ids_json, subtasks_json,
        start_schedule_mode, start_day_offset, start_fixed_time, start_elapsed_minutes,
        due_schedule_mode, due_day_offset, due_fixed_time, due_elapsed_minutes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET name=excluded.name, title=excluded.title,
       description=excluded.description, priority=excluded.priority,
       estimated_seconds=excluded.estimated_seconds, tag_ids_json=excluded.tag_ids_json,
       subtasks_json=excluded.subtasks_json,
       start_schedule_mode=excluded.start_schedule_mode, start_day_offset=excluded.start_day_offset,
       start_fixed_time=excluded.start_fixed_time, start_elapsed_minutes=excluded.start_elapsed_minutes,
       due_schedule_mode=excluded.due_schedule_mode, due_day_offset=excluded.due_day_offset,
       due_fixed_time=excluded.due_fixed_time, due_elapsed_minutes=excluded.due_elapsed_minutes,
       updated_at=excluded.updated_at`
    ).run(
      templateId,
      name,
      content.title,
      content.description,
      content.priority,
      content.estimatedSeconds,
      JSON.stringify(content.tagIds),
      JSON.stringify(content.subtasks),
      content.startScheduleMode,
      content.startDayOffset,
      content.startFixedTime,
      content.startElapsedMinutes,
      content.dueScheduleMode,
      content.dueDayOffset,
      content.dueFixedTime,
      content.dueElapsedMinutes,
      current?.createdAt ?? now,
      now
    )
  } catch (error) {
    if (error instanceof Error && error.message.toLowerCase().includes('unique'))
      throw new Error('Já existe um modelo com esse nome.', { cause: error })
    throw error
  }
  return listTaskTemplates().find((item) => item.id === templateId)!
}

export function duplicateTaskTemplate(id: string): TaskTemplate {
  validateUuid(id, 'modelo')
  const original = listTaskTemplates().find((template) => template.id === id)
  if (!original) throw new Error('O modelo não foi encontrado.')
  const names = new Set(
    listTaskTemplates().map((template) => template.name.toLocaleLowerCase('pt-BR'))
  )
  const base = `${original.name} (cópia)`.slice(0, 200)
  let name = base
  let suffix = 2
  while (names.has(name.toLocaleLowerCase('pt-BR'))) {
    const ending = ` ${suffix++}`
    name = `${base.slice(0, 200 - ending.length)}${ending}`
  }
  return saveTaskTemplate({ name, content: taskTemplateContent(original) })
}

export function deleteTaskTemplate(id: string): boolean {
  validateUuid(id, 'modelo')
  return getDatabase().prepare('DELETE FROM task_templates WHERE id=?').run(id).changes > 0
}

export function createTasksFromTemplate(
  input: TaskTemplateContent,
  occurrenceAt: string | Date = new Date(),
  onCreated?: (task: Task) => void
): Task {
  const content = validateTaskTemplateContent(input)
  const db = getDatabase()
  db.exec('BEGIN')
  try {
    const usedAt = new Date(occurrenceAt)
    if (!Number.isFinite(usedAt.getTime())) throw new Error('Horário da ocorrência inválido.')
    const root = createTask({
      title: content.title,
      description: content.description,
      priority: content.priority,
      startAt: templateDate(
        content.startScheduleMode,
        content.startDayOffset,
        content.startFixedTime,
        content.startElapsedMinutes,
        usedAt
      ),
      dueAt: templateDate(
        content.dueScheduleMode,
        content.dueDayOffset,
        content.dueFixedTime,
        content.dueElapsedMinutes,
        usedAt
      )
    })
    db.prepare('UPDATE tasks SET estimated_seconds=? WHERE id=?').run(
      content.estimatedSeconds,
      root.id
    )
    replaceTaskTags(root.id, content.tagIds)
    for (const subtask of content.subtasks) {
      createTask({
        title: subtask.title,
        parentTaskId: root.id
      })
    }
    onCreated?.(getTask(root.id))
    db.exec('COMMIT')
    return getTask(root.id)
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

function taskTemplateContent(template: TaskTemplate): TaskTemplateContent {
  return {
    title: template.title,
    description: template.description,
    estimatedSeconds: template.estimatedSeconds,
    priority: template.priority,
    tagIds: template.tagIds,
    startScheduleMode: template.startScheduleMode,
    startDayOffset: template.startDayOffset,
    startFixedTime: template.startFixedTime,
    startElapsedMinutes: template.startElapsedMinutes,
    dueScheduleMode: template.dueScheduleMode,
    dueDayOffset: template.dueDayOffset,
    dueFixedTime: template.dueFixedTime,
    dueElapsedMinutes: template.dueElapsedMinutes,
    subtasks: template.subtasks
  }
}

function validateTemplateName(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 200)
    throw new Error('O nome do modelo deve ter entre 1 e 200 caracteres.')
  return value.trim()
}

export function validateTaskTemplateContent(
  value: unknown,
  requireExistingTags = true
): TaskTemplateContent {
  if (!value || typeof value !== 'object') throw new Error('O conteúdo do modelo é inválido.')
  const data = value as Partial<TaskTemplateContent>
  if (!Array.isArray(data.subtasks) || data.subtasks.length > 500)
    throw new Error('A estrutura de subtarefas do modelo é inválida.')
  const readNode = (node: unknown): TaskTemplateSubtask => {
    if (!node || typeof node !== 'object') throw new Error('Uma subtarefa do modelo é inválida.')
    const item = node as Partial<TaskTemplateSubtask>
    return { title: validateTaskTitle(item.title) }
  }
  return {
    title: validateTaskTitle(data.title),
    description: data.description === undefined ? '' : validateDescription(data.description),
    estimatedSeconds:
      data.estimatedSeconds === undefined ? null : validateEstimatedSeconds(data.estimatedSeconds),
    priority: data.priority === undefined ? null : validatePriority(data.priority),
    tagIds:
      data.tagIds === undefined
        ? []
        : requireExistingTags
          ? validateTagIds(data.tagIds)
          : validateTemplateTagIds(data.tagIds),
    startScheduleMode: validateTemplateScheduleMode(data.startScheduleMode),
    startDayOffset: validateTemplateDayOffset(data.startDayOffset),
    startFixedTime: validateTemplateTime(data.startFixedTime),
    startElapsedMinutes: validateTemplateElapsedMinutes(data.startElapsedMinutes),
    dueScheduleMode: validateTemplateScheduleMode(data.dueScheduleMode),
    dueDayOffset: validateTemplateDayOffset(data.dueDayOffset),
    dueFixedTime: validateTemplateTime(data.dueFixedTime),
    dueElapsedMinutes: validateTemplateElapsedMinutes(data.dueElapsedMinutes),
    subtasks: data.subtasks.map(readNode)
  }
}

function validateTemplateScheduleMode(value: unknown): 'fixed' | 'after' | null {
  if (value === undefined || value === null) return null
  if (value !== 'fixed' && value !== 'after') throw new Error('Invalid template date mode.')
  return value
}

function validateTemplateDayOffset(value: unknown): number | null {
  if (value === undefined || value === null) return null
  if (!Number.isSafeInteger(value) || (value as number) < 0 || (value as number) > 36500)
    throw new Error('Invalid template day offset.')
  return value as number
}

function validateTemplateTime(value: unknown): string | null {
  if (value === undefined || value === null) return null
  if (typeof value !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value))
    throw new Error('Invalid template fixed time.')
  return value
}

function validateTemplateElapsedMinutes(value: unknown): number | null {
  if (value === undefined || value === null) return null
  if (!Number.isSafeInteger(value) || (value as number) < 0 || (value as number) >= 1440)
    throw new Error('Invalid template elapsed time.')
  return value as number
}

function templateDate(
  mode: 'fixed' | 'after' | null,
  dayOffset: number | null,
  fixedTime: string | null,
  elapsedMinutes: number | null,
  usedAt: Date
): string | null {
  if (mode === null || dayOffset === null) return null
  const date = new Date(usedAt)
  if (mode === 'after') {
    return new Date(
      date.getTime() + dayOffset * 86_400_000 + (elapsedMinutes ?? 0) * 60_000
    ).toISOString()
  }
  date.setHours(0, 0, 0, 0)
  date.setDate(date.getDate() + dayOffset)
  const [hours, minutes] = (fixedTime ?? '09:00').split(':').map(Number)
  date.setHours(hours, minutes, 0, 0)
  return date.toISOString()
}
function validateTemplateTagIds(value: unknown): string[] {
  if (!Array.isArray(value) || value.some((id) => typeof id !== 'string'))
    throw new Error('A seleção de tags do modelo é inválida.')
  const ids = [...new Set(value as string[])]
  if (MAX_TAGS_PER_TASK > 0 && ids.length > MAX_TAGS_PER_TASK)
    throw new Error(`Uma tarefa pode ter no máximo ${MAX_TAGS_PER_TASK} tags.`)
  ids.forEach((id) => validateUuid(id, 'tag'))
  return ids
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
  const db = getDatabase()
  db.exec('BEGIN')
  try {
    db.prepare('DELETE FROM tags WHERE id=?').run(id)
    const templates = db
      .prepare(
        'SELECT id, tag_ids_json AS tagIdsJson, subtasks_json AS subtasksJson FROM task_templates'
      )
      .all() as {
      id: string
      tagIdsJson: string
      subtasksJson: string
    }[]
    const update = db.prepare(
      'UPDATE task_templates SET tag_ids_json=?, subtasks_json=?, updated_at=? WHERE id=?'
    )
    for (const template of templates) {
      const tagIds = (JSON.parse(template.tagIdsJson) as string[]).filter((tagId) => tagId !== id)
      const subtasks = (JSON.parse(template.subtasksJson) as TaskTemplateSubtask[]).map((item) => ({
        title: item.title
      }))
      update.run(
        JSON.stringify(tagIds),
        JSON.stringify(subtasks),
        new Date().toISOString(),
        template.id
      )
    }
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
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
    tags: [],
    subtasks: [],
    subtaskProgress: { completed: 0, total: 0 }
  }
  connection
    .prepare(
      `INSERT INTO tasks (id, title, status, position, created_at, updated_at, parent_task_id, description, start_at, due_at, priority)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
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
      task.priority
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
  const updatedAt = new Date().toISOString()
  const db = getDatabase()
  db.exec('BEGIN')
  try {
    const result = db
      .prepare(
        `UPDATE tasks SET title = ?, description = ?, start_at = ?, due_at = ?,
       estimated_seconds = ?, priority = ?, complete_when_subtasks_complete = ?, updated_at = ? WHERE id = ?`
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
        updatedAt,
        id
      )
    if (result.changes === 0) throw new Error('A tarefa não foi encontrada.')
    if (tagIds !== undefined) replaceTaskTags(id, tagIds)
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
  return setTaskStatus(id, status.name)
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

export function deleteAllTasks(): number {
  const db = getDatabase()
  const { count } = db.prepare('SELECT COUNT(*) AS count FROM tasks').get() as { count: number }
  db.prepare('DELETE FROM tasks').run()
  return count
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
         complete_when_subtasks_complete AS completeWhenSubtasksComplete
       FROM tasks WHERE id = ?`
    )
    .get(id) as Task | undefined
  if (!task) throw new Error('A tarefa não foi encontrada.')
  const base = {
    ...task,
    completeWhenSubtasksComplete: Boolean(task.completeWhenSubtasksComplete),
    tags: readTaskTags(id),
    subtasks: [],
    subtaskProgress: { completed: 0, total: 0 }
  } as Task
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

export function listTaskRoutines(): TaskRoutine[] {
  return getDatabase()
    .prepare('SELECT data_json AS data FROM task_routines ORDER BY updated_at DESC')
    .all()
    .map((row) => JSON.parse((row as { data: string }).data) as TaskRoutine)
}

export function saveTaskRoutine(input: TaskRoutine): TaskRoutine {
  const name = typeof input?.name === 'string' ? input.name.trim() : ''
  if (!name) throw new Error('Informe o nome da rotina.')
  if (!Array.isArray(input.items)) throw new Error('A lista de itens da rotina é inválida.')
  const startsAt = validateRoutineDate(input.startsAt, 'início')
  const endsAt =
    input.endsAt == null || input.endsAt === ''
      ? null
      : validateRoutineDate(input.endsAt, 'término')
  if (endsAt && endsAt < startsAt)
    throw new Error('O término da rotina deve ser posterior ao início.')
  const db = getDatabase()
  const existing = input.id
    ? (db.prepare('SELECT data_json AS data FROM task_routines WHERE id=?').get(input.id) as
        { data: string } | undefined)
    : undefined
  const oldRoutine = existing ? (JSON.parse(existing.data) as TaskRoutine) : null
  const now = new Date()
  const startChanged = oldRoutine !== null && oldRoutine.startsAt !== startsAt
  const routine: TaskRoutine = {
    ...input,
    id: input.id || randomUUID(),
    name,
    description: typeof input.description === 'string' ? input.description.trim() : '',
    startsAt,
    endsAt,
    items: input.items.map((item) =>
      validateRoutineItem(
        item,
        startChanged ? undefined : oldRoutine?.items.find((old) => old.id === item.id),
        oldRoutine
          ? new Date(Math.max(now.getTime(), new Date(startsAt).getTime()))
          : new Date(new Date(startsAt).getTime() - 1)
      )
    )
  }
  if (routine.setupPending) routine.status = 'paused'
  if (!oldRoutine && input.runImmediately) {
    routine.items.forEach((item) => {
      item.nextRunAt = startsAt
    })
  } else if (!oldRoutine) {
    routine.items
      .filter((item) => item.frequency === 'once')
      .forEach((item) => {
        item.nextRunAt = startsAt
      })
    routine.items
      .filter(
        (item) =>
          item.frequency === 'recurring' && (item.unit === 'minutes' || item.unit === 'hours')
      )
      .forEach((item) => {
        const interval = item.interval * (item.unit === 'hours' ? 3_600_000 : 60_000)
        item.nextRunAt = new Date(new Date(startsAt).getTime() + interval).toISOString()
      })
  }
  if (routine.status !== 'paused' && endsAt && new Date(endsAt) < now) routine.status = 'ended'
  else if (routine.status !== 'paused' && new Date(startsAt) > now) routine.status = 'waiting'
  else if (routine.status === 'waiting' || !routine.status) routine.status = 'active'
  db.prepare(
    `INSERT INTO task_routines(id,data_json,updated_at) VALUES(?,?,?)
    ON CONFLICT(id) DO UPDATE SET data_json=excluded.data_json,updated_at=excluded.updated_at`
  ).run(routine.id, JSON.stringify(routine), now.toISOString())
  return routine
}

export function deleteTaskRoutine(id: string): boolean {
  const db = getDatabase()
  const routine = db.prepare('SELECT data_json AS data FROM task_routines WHERE id=?').get(id) as
    { data: string } | undefined
  if (!routine) return false
  const itemIds = (JSON.parse(routine.data) as TaskRoutine).items.map((item) => item.id)
  db.exec('BEGIN')
  try {
    const remove = db.prepare('DELETE FROM routine_executions WHERE item_id=?')
    itemIds.forEach((itemId) => remove.run(itemId))
    db.prepare('DELETE FROM task_routines WHERE id=?').run(id)
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
  return true
}

export function setRoutinePaused(id: string, paused: boolean, itemId?: string): TaskRoutine {
  const db = getDatabase()
  const row = db.prepare('SELECT data_json AS data FROM task_routines WHERE id=?').get(id) as
    { data: string } | undefined
  if (!row) throw new Error('A rotina não foi encontrada.')
  const routine = JSON.parse(row.data) as TaskRoutine
  const now = new Date()
  if (routine.endsAt && new Date(routine.endsAt) <= now && routine.status === 'paused') {
    routine.status = 'ended'
    routine.items.forEach((item) => {
      item.status = 'ended'
      item.nextRunAt = null
    })
    db.prepare('UPDATE task_routines SET data_json=?,updated_at=? WHERE id=?').run(
      JSON.stringify(routine),
      now.toISOString(),
      id
    )
    return routine
  }
  if (itemId) {
    const item = routine.items.find((entry) => entry.id === itemId)
    if (!item) throw new Error('O item da rotina não foi encontrado.')
    if (paused) item.status = 'paused'
    else if (item.status === 'paused') {
      item.status = 'active'
      item.nextRunAt =
        item.frequency === 'once'
          ? new Date(now.getTime() + 60_000).toISOString()
          : nextItemOccurrence(item, now)
    }
    if (item.status === 'active' && routine.status === 'paused')
      routine.status = new Date(routine.startsAt) > now ? 'waiting' : 'active'
    else if (routine.items.every((entry) => entry.status === 'paused' || entry.status === 'ended'))
      routine.status = 'paused'
  } else if (paused) {
    routine.pausedItemStates = Object.fromEntries(
      routine.items.filter((item) => item.status !== 'ended').map((item) => [item.id, item.status])
    )
    routine.items.forEach((item) => {
      if (item.status !== 'ended') item.status = 'paused'
    })
    routine.status = 'paused'
  } else if (routine.status === 'paused') {
    routine.status = new Date(routine.startsAt) > now ? 'waiting' : 'active'
    routine.items.forEach((item) => {
      if (item.status !== 'paused') return
      const previous = routine.pausedItemStates?.[item.id] ?? 'active'
      item.status = previous
      if (item.status === 'active' || item.status === 'failed') {
        item.nextRunAt =
          item.frequency === 'once'
            ? new Date(now.getTime() + 60_000).toISOString()
            : nextItemOccurrence(item, now)
      }
    })
    delete routine.pausedItemStates
  }
  db.prepare('UPDATE task_routines SET data_json=?,updated_at=? WHERE id=?').run(
    JSON.stringify(routine),
    now.toISOString(),
    id
  )
  return routine
}

function validateRoutineDate(value: unknown, label: string): string {
  if (typeof value !== 'string' || !Number.isFinite(new Date(value).getTime()))
    throw new Error(`A data de ${label} é inválida.`)
  return new Date(value).toISOString()
}

function validateRoutineItem(
  item: RoutineItem,
  oldItem: RoutineItem | undefined,
  anchor: Date
): RoutineItem {
  if (!item || typeof item.id !== 'string' || !item.id)
    throw new Error('Identificador de item inválido.')
  const content = validateTaskTemplateContent(item.content)
  if (item.frequency !== 'once' && item.frequency !== 'recurring')
    throw new Error('Selecione a frequência do item.')
  if (item.frequency === 'recurring' && (!Number.isSafeInteger(item.interval) || item.interval < 1))
    throw new Error('A frequência recorrente deve ser maior que zero.')
  if (!['minutes', 'hours', 'days', 'weekdays'].includes(item.unit))
    throw new Error('Selecione uma unidade de frequência válida.')
  const validateTime = (value: unknown, label: string): string => {
    if (typeof value !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value))
      throw new Error(`O horário de ${label} é inválido.`)
    return value
  }
  const dailyTime = validateTime(item.dailyTime, 'execução')
  const weekdays = [...new Set(item.weekdays ?? [])].sort((left, right) => left - right)
  if (
    item.frequency === 'recurring' &&
    item.unit === 'weekdays' &&
    (!weekdays.length || weekdays.some((day) => !Number.isInteger(day) || day < 0 || day > 6))
  ) {
    throw new Error('Selecione ao menos um dia da semana para o item.')
  }
  const scheduleMinute = (
    mode: 'fixed' | 'after' | null,
    dayOffset: number | null,
    fixedTime: string | null,
    elapsedMinutes: number | null
  ): number | null => {
    if (mode === null || dayOffset === null) return null
    if (mode === 'after') return dayOffset * 1440 + (elapsedMinutes ?? 0)
    const [hour, minute] = (fixedTime ?? '09:00').split(':').map(Number)
    return dayOffset * 1440 + hour * 60 + minute
  }
  const taskStart = scheduleMinute(
    content.startScheduleMode,
    content.startDayOffset,
    content.startFixedTime,
    content.startElapsedMinutes
  )
  const taskDue = scheduleMinute(
    content.dueScheduleMode,
    content.dueDayOffset,
    content.dueFixedTime,
    content.dueElapsedMinutes
  )
  if (taskStart !== null && taskDue !== null && taskDue < taskStart)
    throw new Error('O término da tarefa deve ser posterior ao início.')
  const changedFrequency =
    !oldItem ||
    oldItem.frequency !== item.frequency ||
    oldItem.interval !== item.interval ||
    oldItem.unit !== item.unit ||
    oldItem.dailyTime !== dailyTime ||
    (oldItem.weekdays ?? []).join(',') !== weekdays.join(',')
  const nextRunAt =
    oldItem && !changedFrequency && oldItem.nextRunAt
      ? oldItem.nextRunAt
      : nextItemOccurrence(item, anchor)
  return {
    ...item,
    content,
    dailyTime,
    weekdays,
    status: item.status || 'active',
    addedAt:
      oldItem?.addedAt ??
      (item.addedAt && Number.isFinite(new Date(item.addedAt).getTime())
        ? new Date(item.addedAt).toISOString()
        : new Date().toISOString()),
    nextRunAt:
      item.status === 'paused' || item.status === 'ended' ? (item.nextRunAt ?? null) : nextRunAt
  }
}

function nextItemOccurrence(item: RoutineItem, after: Date): string | null {
  if (item.frequency === 'once') return new Date(after.getTime() + 60_000).toISOString()
  if (item.unit === 'minutes' || item.unit === 'hours') {
    const step = item.interval * (item.unit === 'hours' ? 3_600_000 : 60_000)
    return new Date(after.getTime() + step).toISOString()
  }
  const candidate = new Date(after)
  const [hours, minutes] = item.dailyTime.split(':').map(Number)
  if (item.unit === 'weekdays') {
    const selected = new Set(item.weekdays ?? [])
    for (let dayOffset = 0; dayOffset <= 7; dayOffset++) {
      const possible = new Date(after)
      possible.setDate(possible.getDate() + dayOffset)
      possible.setHours(hours, minutes, 0, 0)
      if (selected.has(possible.getDay()) && possible > after) return possible.toISOString()
    }
    return null
  }
  candidate.setHours(hours, minutes, 0, 0)
  if (candidate <= after) candidate.setDate(candidate.getDate() + item.interval)
  return candidate.toISOString()
}

export function processTaskRoutineOccurrences(
  nowValue = new Date()
): { routineName: string; taskTitles: string[]; failures: string[] }[] {
  const now = new Date(nowValue)
  if (!Number.isFinite(now.getTime())) throw new Error('Horário atual inválido.')
  const db = getDatabase()
  const results: { routineName: string; taskTitles: string[]; failures: string[] }[] = []
  for (const routine of listTaskRoutines()) {
    const routineStart = new Date(routine.startsAt)
    const routineEnd = routine.endsAt ? new Date(routine.endsAt) : null
    if (routine.status === 'paused') {
      if (routineEnd && routineEnd <= now) {
        routine.status = 'ended'
        routine.items.forEach((item) => {
          item.status = 'ended'
          item.nextRunAt = null
        })
        db.prepare('UPDATE task_routines SET data_json=?,updated_at=? WHERE id=?').run(
          JSON.stringify(routine),
          now.toISOString(),
          routine.id
        )
      }
      continue
    }
    if (routineStart > now) {
      routine.status = 'waiting'
      db.prepare('UPDATE task_routines SET data_json=?,updated_at=? WHERE id=?').run(
        JSON.stringify(routine),
        now.toISOString(),
        routine.id
      )
      continue
    }
    const execution = {
      routineName: routine.name,
      taskTitles: [] as string[],
      failures: [] as string[]
    }
    for (const item of routine.items) {
      if (item.status === 'paused' || item.status === 'ended') continue
      const failedRows = db
        .prepare(
          'SELECT occurrence_at AS occurrenceAt FROM routine_executions WHERE item_id=? AND error IS NOT NULL ORDER BY occurrence_at'
        )
        .all(item.id) as { occurrenceAt: string }[]
      const pending = [...failedRows.map((row) => row.occurrenceAt)]
      const pendingKeys = new Set(pending)
      let occurrence = item.nextRunAt
        ? new Date(item.nextRunAt)
        : new Date(Math.max(routineStart.getTime(), new Date(item.addedAt).getTime()))
      while (occurrence <= now && (!routineEnd || occurrence <= routineEnd)) {
        const key = occurrence.toISOString()
        if (!pendingKeys.has(key)) {
          pending.push(key)
          pendingKeys.add(key)
        }
        if (item.frequency === 'once') break
        occurrence = new Date(nextItemOccurrence(item, occurrence)!)
      }
      pending.sort()
      for (const occurrenceAt of pending) {
        if (new Date(occurrenceAt) > now || (routineEnd && new Date(occurrenceAt) > routineEnd))
          continue
        const logged = db
          .prepare(
            'SELECT task_id AS taskId, error FROM routine_executions WHERE item_id=? AND occurrence_at=?'
          )
          .get(item.id, occurrenceAt) as { taskId: string | null; error: string | null } | undefined
        if (logged?.taskId) continue
        try {
          db.prepare(
            `INSERT INTO routine_executions(item_id,occurrence_at) VALUES(?,?) ON CONFLICT(item_id,occurrence_at) DO UPDATE SET error=NULL`
          ).run(item.id, occurrenceAt)
          const content = item.content
          let createdTaskId = ''
          const task = createTasksFromTemplate(content, occurrenceAt, (created) => {
            createdTaskId = created.id
            db.prepare(
              'UPDATE routine_executions SET task_id=?,error=NULL,completed_at=? WHERE item_id=? AND occurrence_at=?'
            ).run(created.id, new Date().toISOString(), item.id, occurrenceAt)
          })
          if (!createdTaskId) throw new Error('A tarefa não foi confirmada.')
          execution.taskTitles.push(task.title)
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Falha ao gerar a tarefa.'
          db.prepare(
            'INSERT INTO routine_executions(item_id,occurrence_at,error) VALUES(?,?,?) ON CONFLICT(item_id,occurrence_at) DO UPDATE SET error=excluded.error'
          ).run(item.id, occurrenceAt, message)
          execution.failures.push(`${item.content.title}: ${message}`)
        }
      }
      if (item.frequency === 'once' && pending.some((date) => new Date(date) <= now)) {
        const failed = db
          .prepare('SELECT 1 FROM routine_executions WHERE item_id=? AND error IS NOT NULL LIMIT 1')
          .get(item.id)
        item.status = failed ? 'failed' : 'ended'
        item.nextRunAt = failed
          ? (pending.find((date) =>
              db
                .prepare(
                  'SELECT error FROM routine_executions WHERE item_id=? AND occurrence_at=? AND error IS NOT NULL'
                )
                .get(item.id, date)
            ) ?? null)
          : null
      } else if (item.frequency === 'recurring' && item.status === 'active') {
        let next = item.nextRunAt
          ? new Date(item.nextRunAt)
          : new Date(Math.max(routineStart.getTime(), new Date(item.addedAt).getTime()))
        while (next <= now) next = new Date(nextItemOccurrence(item, next)!)
        item.nextRunAt = next.toISOString()
      }
      const unresolvedFailure = db
        .prepare('SELECT 1 FROM routine_executions WHERE item_id=? AND error IS NOT NULL LIMIT 1')
        .get(item.id)
      if (unresolvedFailure && item.status !== 'ended') item.status = 'failed'
      else if (!unresolvedFailure && item.status === 'failed') item.status = 'active'
    }
    if (execution.taskTitles.length || execution.failures.length) results.push(execution)
    if (routineEnd && routineEnd <= now) {
      routine.items.forEach((item) => {
        if (item.status === 'failed') return
        item.status = 'ended'
        item.nextRunAt = null
      })
      routine.status = routine.items.some((item) => item.status === 'failed') ? 'failed' : 'ended'
    } else if (routine.items.every((item) => item.status === 'ended')) routine.status = 'ended'
    else if (routine.items.every((item) => item.status === 'paused' || item.status === 'ended'))
      routine.status = 'paused'
    else routine.status = execution.failures.length ? 'failed' : 'active'
    db.prepare('UPDATE task_routines SET data_json=?,updated_at=? WHERE id=?').run(
      JSON.stringify(routine),
      now.toISOString(),
      routine.id
    )
  }
  return results
}
