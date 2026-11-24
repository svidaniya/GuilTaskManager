/* eslint-disable @typescript-eslint/explicit-function-return-type -- JavaScript test runner. */
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import { after, test } from 'node:test'
import ts from 'typescript'

const require = createRequire(import.meta.url)
const directory = mkdtempSync(join(tmpdir(), 'guil-preferences-'))
const modules = new Map()

function load(entry) {
  const filename = resolve(entry)
  if (modules.has(filename)) return modules.get(filename)
  const code = ts.transpileModule(readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  }).outputText
  const module = { exports: {} }
  runInNewContext(code, {
    module,
    exports: module.exports,
    require: (name) =>
      name === 'electron'
        ? { app: { getPath: () => directory } }
        : name.startsWith('.')
          ? load(resolve(dirname(filename), `${name}.ts`))
          : require(name)
  })
  modules.set(filename, module.exports)
  return module.exports
}

const { DEFAULT_PREFERENCES, PREFERENCES_KEY, validatePreferences } = load(
  'src/shared/preferences.ts'
)
const { groupTasks } = load('src/renderer/src/features/tasks/organizeTasks.ts')
const { readablePriorityColor } = load('src/shared/preferenceColors.ts')
const db = load('src/main/database.ts')
const clone = (value) => JSON.parse(JSON.stringify(value))

after(() => {
  db.closeDatabase()
  assert.equal(dirname(resolve(directory)), resolve(tmpdir()))
  assert.ok(basename(directory).startsWith('guil-preferences-'))
  rmSync(directory, { recursive: true, force: true })
})

test('preferences persist across database reopen without modifying task, status, tag or timer data', () => {
  try {
    const task = db.createTask({ title: 'Preservar tarefa existente' })
    db.updateTask(task.id, {
      title: task.title,
      priority: 'Alta',
      description: 'Descrição preservada'
    })
    db.createTask({ title: 'Subtarefa', parentTaskId: task.id })
    db.startTaskTimer(task.id)
    const tables = [
      'tasks',
      'task_statuses',
      'tags',
      'task_tags',
      'time_entries',
      'time_adjustments'
    ]
    const snapshot = () =>
      JSON.stringify(
        tables.map((table) => db.getDatabase().prepare(`SELECT * FROM ${table}`).all())
      )
    const before = snapshot()
    const next = clone(DEFAULT_PREFERENCES)
    Object.assign(next, {
      theme: 'light',
      density: 'compact',
      reduceMotion: true,
      initialView: 'kanban'
    })
    next.taskOrganization = { field: 'dueAt', direction: 'desc', groupBy: 'tag' }
    next.priorities.Alta = { label: 'Importante', color: '#ffffff' }
    db.writeSetting('appearance.theme', 'dark')
    db.writeSetting(PREFERENCES_KEY, next)
    db.closeDatabase()
    assert.deepEqual(JSON.parse(JSON.stringify(db.readSetting(PREFERENCES_KEY))), next)
    assert.equal(snapshot(), before)
    assert.equal(db.listTasks().find((item) => item.id === task.id).priority, 'Alta')
    assert.equal(db.getTimeTrackerState().active.taskId, task.id)
    assert.equal(db.readSetting('appearance.theme'), 'dark')
  } finally {
    db.closeDatabase()
  }
})

test('invalid settings are rejected and leave the saved value intact', () => {
  db.writeSetting(PREFERENCES_KEY, DEFAULT_PREFERENCES)
  const before = JSON.stringify(db.readSetting(PREFERENCES_KEY))
  for (const patch of [
    { theme: 'system' },
    { density: 'tiny' },
    { reduceMotion: 'false' },
    { uiSoundsEnabled: 'false' },
    { initialView: 'unknown' },
    { taskOrganization: { field: 'status', direction: 'asc', groupByStatus: false } },
    { taskOrganization: { field: 'title', direction: 'asc', groupBy: 'assignee' } },
    { priorities: null },
    { priorities: { ...DEFAULT_PREFERENCES.priorities, Alta: { label: '', color: '#000000' } } },
    {
      priorities: {
        ...DEFAULT_PREFERENCES.priorities,
        Alta: { label: 'Urgente', color: '#000000' }
      }
    },
    { priorities: { ...DEFAULT_PREFERENCES.priorities, Alta: { label: 'Alta', color: 'red' } } }
  ]) {
    assert.throws(() => db.writeSetting(PREFERENCES_KEY, { ...DEFAULT_PREFERENCES, ...patch }))
    assert.equal(JSON.stringify(db.readSetting(PREFERENCES_KEY)), before)
  }
  assert.throws(() => validatePreferences(null))
  const legacyPreferences = clone(DEFAULT_PREFERENCES)
  delete legacyPreferences.uiSoundsEnabled
  delete legacyPreferences.taskOrganization
  assert.equal(validatePreferences(legacyPreferences).uiSoundsEnabled, true)
  assert.deepEqual(
    JSON.parse(JSON.stringify(validatePreferences(legacyPreferences).taskOrganization)),
    JSON.parse(JSON.stringify(DEFAULT_PREFERENCES.taskOrganization))
  )
  const legacyGroupedPreferences = clone(DEFAULT_PREFERENCES)
  delete legacyGroupedPreferences.taskOrganization.groupBy
  legacyGroupedPreferences.taskOrganization.groupByStatus = true
  assert.equal(validatePreferences(legacyGroupedPreferences).taskOrganization.groupBy, 'status')
  assert.equal(
    validatePreferences({ ...DEFAULT_PREFERENCES, uiSoundsEnabled: false }).uiSoundsEnabled,
    false
  )
  const input = clone(DEFAULT_PREFERENCES)
  input.priorities.Alta.label = '  Importante  '
  assert.equal(validatePreferences(input).priorities.Alta.label, 'Importante')
  db.closeDatabase()
})

test('tasks can be grouped by tags and priority, including missing values', () => {
  const firstTag = { id: 'tag-a', name: 'Casa', color: '#000000' }
  const secondTag = { id: 'tag-b', name: 'Trabalho', color: '#ffffff' }
  const tasks = [
    { id: 'one', status: 'Aberta', priority: 'Alta', tags: [firstTag, secondTag] },
    { id: 'two', status: 'Aberta', priority: null, tags: [] }
  ]

  const tagGroups = groupTasks(
    tasks,
    'tag',
    [],
    [firstTag, secondTag],
    (value) => value ?? 'Sem prioridade'
  )
  assert.deepEqual(
    JSON.parse(
      JSON.stringify(
        tagGroups.map((group) => [group.id, group.name, group.tasks.map((task) => task.id)])
      )
    ),
    [
      ['tag:tag-a', 'Casa', ['one']],
      ['tag:tag-b', 'Trabalho', ['one']],
      ['tag:none', 'Sem tag', ['two']]
    ]
  )

  const priorityGroups = groupTasks(tasks, 'priority', [], [], (value) => value ?? 'Sem prioridade')
  assert.deepEqual(
    JSON.parse(
      JSON.stringify(
        priorityGroups.map((group) => [group.name, group.tasks.map((task) => task.id)])
      )
    ),
    [
      ['Alta', ['one']],
      ['Sem prioridade', ['two']]
    ]
  )
})

test('task timer can end at a Pomodoro deadline without accepting future end times', async () => {
  const task = db.createTask({ title: 'Tarefa do Pomodoro' })
  db.startTaskTimer(task.id)
  await new Promise((resolve) => setTimeout(resolve, 10))
  const endedAt = new Date().toISOString()
  const state = db.pauseTaskTimer(task.id, endedAt)
  assert.equal(state.active, null)
  assert.equal(db.listTimeSessions(task.id)[0].endedAt, endedAt)

  db.startTaskTimer(task.id)
  assert.throws(
    () => db.pauseTaskTimer(task.id, new Date(Date.now() + 60_000).toISOString()),
    /futuro/
  )
  assert.equal(db.getTimeTrackerState().active.taskId, task.id)
  db.pauseTaskTimer(task.id)
})

function luminance(hex) {
  const rgb = [1, 3, 5].map((offset) => {
    const value = parseInt(hex.slice(offset, offset + 2), 16) / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  })
  return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722
}

test('custom priority colors maintain at least 4.5:1 text contrast in both themes', () => {
  for (const theme of ['dark', 'light']) {
    for (const color of [
      '#000000',
      '#ffffff',
      '#ff0000',
      '#00ff00',
      '#0000ff',
      ...Object.values(DEFAULT_PREFERENCES.priorities).map((item) => item.color)
    ]) {
      const result = luminance(readablePriorityColor(color, theme))
      for (const surface of theme === 'dark'
        ? ['#111214', '#191a1e', '#24252b']
        : ['#ffffff', '#f7f7f9', '#ededf2']) {
        const background = luminance(surface)
        assert.ok(
          (Math.max(result, background) + 0.05) / (Math.min(result, background) + 0.05) >= 4.5,
          `${theme}: ${color} on ${surface}`
        )
      }
    }
  }
})
