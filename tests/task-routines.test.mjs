/* eslint-disable @typescript-eslint/explicit-function-return-type -- JavaScript test runner. */
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import { after, beforeEach, test } from 'node:test'
import ts from 'typescript'

const require = createRequire(import.meta.url)
const directory = mkdtempSync(join(tmpdir(), 'guil-routines-'))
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

const db = load('src/main/database.ts')
const databasePath = join(directory, 'routines.sqlite')
db.selectDatabase(databasePath)

const content = (title, options = {}) => ({
  title,
  description: '',
  estimatedSeconds: null,
  priority: null,
  tagIds: [],
  startScheduleMode: null,
  startDayOffset: null,
  startFixedTime: null,
  startElapsedMinutes: null,
  dueScheduleMode: null,
  dueDayOffset: null,
  dueFixedTime: null,
  dueElapsedMinutes: null,
  subtasks: [],
  ...options
})

const routineItem = (title, frequency = 'recurring', interval = 1, options = {}) => ({
  id: crypto.randomUUID(),
  content: content(title),
  frequency,
  interval,
  unit: 'minutes',
  weekdays: [],
  dailyTime: '09:00',
  status: 'active',
  nextRunAt: null,
  addedAt: '2026-01-01T10:00:00.000Z',
  ...options
})

const makeRoutine = (items, options = {}) => ({
  id: crypto.randomUUID(),
  name: 'Rotina de testes',
  description: 'Contexto da rotina',
  startsAt: '2026-01-01T10:00:00.000Z',
  endsAt: null,
  runImmediately: false,
  status: 'active',
  items,
  ...options
})

const processAt = (value) => db.processTaskRoutineOccurrences(new Date(value))

after(() => {
  db.closeDatabase()
  assert.equal(dirname(resolve(directory)), resolve(tmpdir()))
  assert.ok(basename(directory).startsWith('guil-routines-'))
  rmSync(directory, { recursive: true, force: true })
})

beforeEach(() => {
  for (const routine of db.listTaskRoutines()) db.deleteTaskRoutine(routine.id)
  for (const task of db.listTasks()) db.deleteTask(task.id)
})

test('routine items keep independent frequencies and recover overdue occurrences idempotently', () => {
  const fast = routineItem('A cada minuto')
  const slow = routineItem('A cada duas horas', 'recurring', 2, { unit: 'hours' })
  db.saveTaskRoutine(makeRoutine([fast, slow]))

  const firstRun = processAt('2026-01-01T10:03:00.000Z')
  assert.equal(firstRun[0].taskTitles.length, 3)
  assert.deepEqual(
    db.listTasks().map((task) => task.title),
    ['A cada minuto', 'A cada minuto', 'A cada minuto']
  )

  assert.equal(processAt('2026-01-01T10:03:00.000Z').length, 0)
  assert.equal(db.listTasks().length, 3)

  processAt('2026-01-01T12:00:00.000Z')
  assert.equal(db.listTasks().filter((task) => task.title === 'A cada duas horas').length, 1)
})

test('a failed item retries its own occurrence without duplicating sibling tasks', () => {
  const missingTagId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
  const tag = db.saveTag({ name: 'Tag de teste', color: '#ab12ef' }, missingTagId)[0]
  const failing = routineItem('Tarefa com tag inválida', 'recurring', 5, {
    content: content('Tarefa com tag inválida', { tagIds: [tag.id] })
  })
  const successful = routineItem('Tarefa independente', 'recurring', 5)
  db.saveTaskRoutine(makeRoutine([failing, successful]))
  db.deleteTag(tag.id)

  const failures = processAt('2026-01-01T10:05:00.000Z')
  assert.equal(failures[0].taskTitles.length, 1)
  assert.equal(failures[0].failures.length, 1)
  assert.equal(db.listTasks().filter((task) => task.title === 'Tarefa independente').length, 1)

  db.saveTag({ name: 'Tag restaurada', color: '#ab12ef' }, missingTagId)
  const retried = processAt('2026-01-01T10:05:00.000Z')
  assert.equal(retried[0].taskTitles.length, 1)
  assert.equal(db.listTasks().filter((task) => task.title === 'Tarefa independente').length, 1)
  assert.equal(db.listTasks().filter((task) => task.title === 'Tarefa com tag inválida').length, 1)
})

test('one-time items end after one generation and routine end time is inclusive', () => {
  const once = routineItem('Uma vez', 'once')
  const recurring = routineItem('Até o término', 'recurring', 1)
  const routine = db.saveTaskRoutine(
    makeRoutine([once, recurring], { endsAt: '2026-01-01T10:02:00.000Z' })
  )

  processAt('2026-01-01T10:02:00.000Z')
  assert.equal(db.listTasks().filter((task) => task.title === 'Uma vez').length, 1)
  assert.equal(db.listTasks().filter((task) => task.title === 'Até o término').length, 2)

  processAt('2026-01-01T10:10:00.000Z')
  assert.equal(db.listTasks().filter((task) => task.title === 'Até o término').length, 2)
  assert.equal(db.listTaskRoutines().find((entry) => entry.id === routine.id).status, 'ended')
})

test('pausing a routine skips paused time and resumption schedules future occurrences', () => {
  const item = routineItem('Com pausa')
  const routine = db.saveTaskRoutine(makeRoutine([item]))
  db.setRoutinePaused(routine.id, true)
  assert.equal(processAt('2026-01-01T10:05:00.000Z').length, 0)
  assert.equal(db.listTasks().length, 0)

  db.setRoutinePaused(routine.id, false)
  const resumed = db.listTaskRoutines().find((entry) => entry.id === routine.id)
  assert.ok(new Date(resumed.items[0].nextRunAt) > new Date('2026-01-01T10:05:00.000Z'))
  processAt('2026-01-01T10:05:00.000Z')
  assert.equal(db.listTasks().length, 0)
})

test('routine and item data persist in the profile database', () => {
  const original = db.saveTaskRoutine(makeRoutine([routineItem('Persistida')]))
  db.closeDatabase()
  db.selectDatabase(databasePath)
  const restored = db.listTaskRoutines().find((routine) => routine.id === original.id)
  assert.equal(restored.name, original.name)
  assert.equal(restored.items[0].content.title, 'Persistida')
  assert.equal(restored.items[0].frequency, 'recurring')
})

test('routines can be activated without tasks and receive tasks later', () => {
  const routine = db.saveTaskRoutine(makeRoutine([]))
  assert.equal(routine.status, 'active')
  assert.deepEqual(routine.items, [])
  assert.equal(processAt('2026-01-01T10:05:00.000Z').length, 0)

  const updated = db.saveTaskRoutine({ ...routine, items: [routineItem('Adicionada depois')] })
  assert.equal(updated.items.length, 1)
  assert.equal(updated.items[0].content.title, 'Adicionada depois')
})

test('template content is copied into the item and generated dates use the occurrence time', () => {
  const tag = db.saveTag({ name: 'Rotina', color: '#8765ab' })[0]
  const template = db.saveTaskTemplate({
    name: 'Modelo base',
    content: content('Título original', {
      description: 'Descrição original',
      estimatedSeconds: 1800,
      priority: 'Alta',
      tagIds: [tag.id],
      startScheduleMode: 'after',
      startDayOffset: 0,
      startElapsedMinutes: 15,
      dueScheduleMode: 'after',
      dueDayOffset: 0,
      dueElapsedMinutes: 60,
      subtasks: [{ title: 'Subtarefa copiada' }]
    })
  })
  const item = routineItem('Título original', 'recurring', 60, {
    content: {
      ...template,
      tagIds: [...template.tagIds],
      subtasks: template.subtasks.map(({ title }) => ({ title }))
    },
    unit: 'minutes'
  })
  const routine = db.saveTaskRoutine(makeRoutine([item]))

  db.saveTaskTemplate(
    { name: template.name, content: { ...content(tag.id), title: 'Modelo alterado' } },
    template.id
  )
  db.deleteTaskTemplate(template.id)
  processAt('2026-01-01T11:00:00.000Z')

  const task = db.listTasks().find((entry) => entry.title === 'Título original')
  assert.ok(task)
  assert.equal(task.startAt, '2026-01-01T11:15:00.000Z')
  assert.equal(task.dueAt, '2026-01-01T12:00:00.000Z')
  assert.equal(task.description, 'Descrição original')
  assert.equal(task.priority, 'Alta')
  assert.equal(task.estimatedSeconds, 1800)
  assert.equal(task.tags[0].id, tag.id)
  assert.equal(task.subtasks[0].title, 'Subtarefa copiada')
  assert.equal(task.subtasks[0].completedAt, null)
  assert.notEqual(task.id, routine.items[0].id)
})

test('daily items use their own local execution and relative task dates', () => {
  const start = new Date(2026, 0, 1, 8, 0, 0)
  const occurrence = new Date(2026, 0, 1, 9, 30, 0)
  const expectedStart = new Date(2026, 0, 1, 15, 0, 0).toISOString()
  const expectedDue = new Date(2026, 0, 1, 16, 0, 0).toISOString()
  const item = routineItem('Reunião às três', 'recurring', 1, {
    unit: 'days',
    dailyTime: '09:30',
    content: content('Reunião às três', {
      startScheduleMode: 'fixed',
      startDayOffset: 0,
      startFixedTime: '15:00',
      dueScheduleMode: 'fixed',
      dueDayOffset: 0,
      dueFixedTime: '16:00'
    })
  })
  db.saveTaskRoutine(makeRoutine([item], { startsAt: start.toISOString() }))

  processAt(occurrence.toISOString())
  const task = db.listTasks().find((entry) => entry.title === 'Reunião às três')
  assert.equal(task.startAt, expectedStart)
  assert.equal(task.dueAt, expectedDue)
})

test('weekday schedules run on the selected local days at their exact time', () => {
  const start = new Date()
  const daysUntilMonday = (1 - start.getDay() + 7) % 7
  start.setDate(start.getDate() + daysUntilMonday)
  start.setHours(8, 0, 0, 0)
  if (start <= new Date()) start.setDate(start.getDate() + 7)
  const occurrence = new Date(start)
  occurrence.setHours(9, 30, 0, 0)
  const item = routineItem('Revisão de segunda', 'recurring', 1, {
    unit: 'weekdays',
    weekdays: [1],
    dailyTime: '09:30'
  })
  const routine = db.saveTaskRoutine(makeRoutine([item], { startsAt: start.toISOString() }))

  processAt(occurrence.toISOString())
  assert.equal(db.listTasks().filter((task) => task.title === 'Revisão de segunda').length, 1)
  const stored = db.listTaskRoutines().find((entry) => entry.id === routine.id)
  const next = new Date(stored.items[0].nextRunAt)
  assert.equal(next.getDay(), 1)
  assert.equal(next.getHours(), 9)
  assert.equal(next.getMinutes(), 30)
})

test('a routine saved in one profile database never runs in another', () => {
  const firstProfilePath = join(directory, 'profile-one.sqlite')
  const secondProfilePath = join(directory, 'profile-two.sqlite')
  db.closeDatabase()
  db.selectDatabase(firstProfilePath)
  const routine = db.saveTaskRoutine(makeRoutine([routineItem('Somente no primeiro perfil')]))

  db.closeDatabase()
  db.selectDatabase(secondProfilePath)
  assert.equal(processAt('2026-01-01T10:10:00.000Z').length, 0)
  assert.equal(db.listTasks().length, 0)

  db.closeDatabase()
  db.selectDatabase(firstProfilePath)
  processAt('2026-01-01T10:01:00.000Z')
  assert.equal(
    db.listTasks().filter((task) => task.title === 'Somente no primeiro perfil').length,
    1
  )
  assert.equal(db.listTaskRoutines().find((item) => item.id === routine.id).id, routine.id)
})

test('future routines wait for their start time and validate their term', () => {
  const startsAt = new Date(Date.now() + 5 * 60_000)
  const routine = db.saveTaskRoutine(
    makeRoutine([routineItem('Futura')], { startsAt: startsAt.toISOString() })
  )
  assert.equal(routine.status, 'waiting')
  assert.throws(() =>
    db.saveTaskRoutine({
      ...routine,
      id: crypto.randomUUID(),
      startsAt: '2026-01-02T10:00:00.000Z',
      endsAt: '2026-01-01T10:00:00.000Z'
    })
  )

  assert.equal(processAt(new Date(startsAt.getTime() - 1).toISOString()).length, 0)
  processAt(new Date(startsAt.getTime() + 60_000).toISOString())
  assert.equal(db.listTasks().filter((task) => task.title === 'Futura').length, 1)
})

test('pausing one item leaves sibling items running and resumes at a future occurrence', () => {
  const startsAt = new Date(Date.now() - 60_000)
  const pausedItem = routineItem('Item pausado', 'recurring', 1, {
    addedAt: startsAt.toISOString()
  })
  const sibling = routineItem('Item ativo', 'recurring', 1, {
    addedAt: startsAt.toISOString()
  })
  const routine = db.saveTaskRoutine(
    makeRoutine([pausedItem, sibling], { startsAt: startsAt.toISOString() })
  )
  processAt(new Date(Date.now()).toISOString())
  assert.equal(db.listTasks().length, 2)

  db.setRoutinePaused(routine.id, true, pausedItem.id)
  const pausedAt = Date.now()
  processAt(new Date(pausedAt + 60_000).toISOString())
  assert.equal(db.listTasks().filter((task) => task.title === 'Item pausado').length, 1)
  assert.ok(db.listTasks().filter((task) => task.title === 'Item ativo').length > 1)

  db.setRoutinePaused(routine.id, false, pausedItem.id)
  const resumed = db.listTaskRoutines().find((entry) => entry.id === routine.id)
  const nextRunAt = new Date(resumed.items.find((item) => item.id === pausedItem.id).nextRunAt)
  assert.ok(nextRunAt > new Date(pausedAt))
  processAt(nextRunAt.toISOString())
  assert.equal(db.listTasks().filter((task) => task.title === 'Item pausado').length, 2)
})
