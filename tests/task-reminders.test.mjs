/* eslint-disable @typescript-eslint/explicit-function-return-type -- JavaScript test runner. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { runInNewContext } from 'node:vm'
import { test } from 'node:test'
import ts from 'typescript'

function load(filename) {
  const code = ts.transpileModule(readFileSync(resolve(filename), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  }).outputText
  const module = { exports: {} }
  runInNewContext(code, { module, exports: module.exports })
  return module.exports
}

const { DEFAULT_PREFERENCES, validatePreferences } = load('src/shared/preferences.ts')
const { getDueTaskReminders } = load('src/shared/taskReminders.ts')

function task(overrides = {}) {
  return {
    id: 'task-1',
    title: 'Preparar apresentação',
    status: 'Pendente',
    startAt: '2025-01-01T12:00:00.000Z',
    dueAt: '2025-01-01T14:00:00.000Z',
    subtasks: [],
    ...overrides
  }
}

test('default reminder schedules and legacy preferences are validated compatibly', () => {
  const legacyPreferences = { ...DEFAULT_PREFERENCES }
  delete legacyPreferences.taskReminders

  const migrated = validatePreferences(legacyPreferences)
  assert.deepEqual(JSON.parse(JSON.stringify(migrated.taskReminders.start)), [
    { minutes: 5, enabled: true },
    { minutes: 30, enabled: true },
    { minutes: 60, enabled: true },
    { minutes: 300, enabled: false }
  ])
  assert.deepEqual(JSON.parse(JSON.stringify(migrated.taskReminders.due)), [
    { minutes: 5, enabled: true },
    { minutes: 30, enabled: true },
    { minutes: 60, enabled: true },
    { minutes: 300, enabled: true }
  ])
})

test('custom reminder intervals are sorted and invalid or duplicate intervals are rejected', () => {
  const custom = {
    ...DEFAULT_PREFERENCES,
    taskReminders: {
      start: [...DEFAULT_PREFERENCES.taskReminders.start, { minutes: 90, enabled: true }],
      due: DEFAULT_PREFERENCES.taskReminders.due
    }
  }
  const validated = validatePreferences(custom)
  assert.deepEqual(
    JSON.parse(JSON.stringify(validated.taskReminders.start)).map((item) => item.minutes),
    [5, 30, 60, 90, 300]
  )
  assert.throws(() =>
    validatePreferences({
      ...DEFAULT_PREFERENCES,
      taskReminders: {
        ...DEFAULT_PREFERENCES.taskReminders,
        start: [...DEFAULT_PREFERENCES.taskReminders.start, { minutes: 60, enabled: true }]
      }
    })
  )
  assert.throws(() =>
    validatePreferences({
      ...DEFAULT_PREFERENCES,
      taskReminders: {
        ...DEFAULT_PREFERENCES.taskReminders,
        due: [...DEFAULT_PREFERENCES.taskReminders.due, { minutes: 0, enabled: true }]
      }
    })
  )
})

test('start and due reminders fire only in their configured windows and skip closed tasks', () => {
  const statuses = [
    { name: 'Pendente', isCompleted: false, isCancelled: false },
    { name: 'Concluída', isCompleted: true, isCancelled: false },
    { name: 'Cancelada', isCompleted: false, isCancelled: true }
  ]
  const preferences = validatePreferences(DEFAULT_PREFERENCES).taskReminders
  const at = (value) => Date.parse(`2025-01-01T${value}:00.000Z`)

  const startReminder = getDueTaskReminders(
    [task()],
    statuses,
    preferences,
    at('10:59') - 1,
    at('11:00') + 1
  )
  assert.deepEqual(
    Array.from(startReminder, (reminder) => reminder.title),
    ['Início da atividade em 1 hora']
  )
  assert.equal(startReminder[0].description, 'Preparar apresentação')

  const dueReminder = getDueTaskReminders(
    [task()],
    statuses,
    preferences,
    at('08:59') - 1,
    at('09:00') + 1
  )
  assert.deepEqual(
    Array.from(dueReminder, (reminder) => reminder.title),
    ['Prazo da atividade vence em 5 horas']
  )

  const onTimeReminders = getDueTaskReminders(
    [task()],
    statuses,
    preferences,
    at('11:59') - 1,
    at('12:00') + 1
  )
  assert.deepEqual(
    Array.from(onTimeReminders, (reminder) => reminder.title),
    ['Atividade marcada para começar agora']
  )

  const completedTask = task({ status: 'Concluída' })
  const cancelledTask = task({ id: 'task-2', status: 'Cancelada' })
  assert.equal(
    getDueTaskReminders(
      [completedTask, cancelledTask],
      statuses,
      preferences,
      at('11:59') - 1,
      at('12:00') + 1
    ).length,
    0
  )
})

test('all default lead times and the due-time notification are scheduled', () => {
  const statuses = [{ name: 'Pendente', isCompleted: false, isCancelled: false }]
  const preferences = validatePreferences(DEFAULT_PREFERENCES).taskReminders
  const startAt = Date.parse('2025-01-01T12:00:00.000Z')
  const dueAt = Date.parse('2025-01-01T14:00:00.000Z')
  const checkAt = (eventTime) =>
    getDueTaskReminders([task()], statuses, preferences, eventTime - 1, eventTime + 1)

  for (const minutes of [60, 30, 5]) {
    const reminders = checkAt(startAt - minutes * 60_000)
    const duration = minutes === 60 ? '1 hora' : `${minutes} minutos`
    assert.deepEqual(
      Array.from(reminders, (reminder) => reminder.title),
      [`Início da atividade em ${duration}`]
    )
  }
  for (const minutes of [300, 60, 30, 5]) {
    const reminders = checkAt(dueAt - minutes * 60_000)
    const duration = minutes === 300 ? '5 horas' : minutes === 60 ? '1 hora' : `${minutes} minutos`
    assert.deepEqual(
      Array.from(reminders, (reminder) => reminder.title),
      [`Prazo da atividade vence em ${duration}`]
    )
  }
  assert.equal(checkAt(startAt - 300 * 60_000).length, 0)
  assert.deepEqual(
    Array.from(checkAt(dueAt), (reminder) => reminder.title),
    ['Prazo da atividade atingido']
  )
})

test('custom reminder windows are included and tasks nested under parents are monitored', () => {
  const preferences = validatePreferences({
    ...DEFAULT_PREFERENCES,
    taskReminders: {
      ...DEFAULT_PREFERENCES.taskReminders,
      start: [...DEFAULT_PREFERENCES.taskReminders.start, { minutes: 15, enabled: true }]
    }
  }).taskReminders
  const parent = task({
    subtasks: [task({ id: 'subtask-1', title: 'Revisar slides' })]
  })
  const reminders = getDueTaskReminders(
    [parent],
    [{ name: 'Pendente', isCompleted: false, isCancelled: false }],
    preferences,
    Date.parse('2025-01-01T11:44:59.000Z'),
    Date.parse('2025-01-01T11:45:01.000Z')
  )
  assert.deepEqual(
    Array.from(reminders, (reminder) => reminder.taskId),
    ['task-1', 'subtask-1']
  )
  assert.deepEqual(
    Array.from(reminders, (reminder) => reminder.title),
    ['Início da atividade em 15 minutos', 'Início da atividade em 15 minutos']
  )
})
