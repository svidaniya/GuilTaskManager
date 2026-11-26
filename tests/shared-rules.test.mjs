/* eslint-disable @typescript-eslint/explicit-function-return-type -- Shared rules and HTTP boundary tests. */
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, test } from 'node:test'
import { load } from './helpers/load.mjs'
import { session, content } from './helpers/session.mjs'

const config = load('src/shared/config.ts')
const { scheduleMinutes } = load('src/shared/schedule.ts')
const { normalizeItem } = load('src/services/routineSchedule.ts')
const { contentFields, subtasks, routineItems, pausedItemStates } = load(
  'src/controllers/taskTemplate.validation.ts'
)
const { taskPriorities, routineFrequencies, routineFrequencyUnits, routineItemStatuses } =
  load('src/shared/task.ts')

test('schedule comparison handles disabled, fixed, default and elapsed times consistently', () => {
  assert.equal(scheduleMinutes(null, 0, null, null), null)
  assert.equal(scheduleMinutes(undefined, undefined, undefined, undefined), null)
  assert.equal(scheduleMinutes('fixed', null, '10:00', null), null)
  assert.equal(scheduleMinutes('fixed', 0, null, null), 540)
  assert.equal(scheduleMinutes('fixed', 1, '10:30', null), 2070)
  assert.equal(scheduleMinutes('after', 1, null, 90), 1530)
  const item = {
    id: randomUUID(),
    content: content(),
    frequency: 'recurring',
    interval: 1,
    unit: 'days',
    weekdays: [],
    dailyTime: config.DEFAULT_SCHEDULE_TIME,
    status: 'active',
    addedAt: '2030-01-01T00:00:00Z',
    nextRunAt: null
  }
  const anchor = new Date('2030-01-01T00:00:00Z')
  item.content = {
    ...content(),
    startScheduleMode: 'fixed',
    startDayOffset: 1,
    startFixedTime: '10:30',
    dueScheduleMode: 'after',
    dueDayOffset: 1,
    dueElapsedMinutes: 90
  }
  assert.throws(() => normalizeItem(item, undefined, anchor), /posterior/)
  item.content.dueElapsedMinutes = 630
  assert.doesNotThrow(() => normalizeItem(item, undefined, anchor))
})

test('shared limits accept the boundary and reject one above it', () => {
  for (const [field, limit] of [
    ['title', config.MAX_TASK_TITLE_LENGTH],
    ['description', config.MAX_TASK_DESCRIPTION_LENGTH]
  ]) {
    assert.equal(contentFields[field]('x'.repeat(limit)).length, limit)
    assert.throws(() => contentFields[field]('x'.repeat(limit + 1)), /limite/)
  }
  assert.equal(
    subtasks(Array.from({ length: config.MAX_TEMPLATE_SUBTASKS }, () => ({ title: 'x' }))).length,
    500
  )
  assert.throws(
    () =>
      subtasks(Array.from({ length: config.MAX_TEMPLATE_SUBTASKS + 1 }, () => ({ title: 'x' }))),
    /subtarefas/
  )
  for (const field of ['startDayOffset', 'dueDayOffset']) {
    assert.equal(contentFields[field](config.MAX_SCHEDULE_DAY_OFFSET), 36500)
    assert.throws(() => contentFields[field](config.MAX_SCHEDULE_DAY_OFFSET + 1))
  }
  for (const field of ['startElapsedMinutes', 'dueElapsedMinutes']) {
    assert.equal(contentFields[field](config.MAX_SCHEDULE_ELAPSED_MINUTES), 1439)
    assert.throws(() => contentFields[field](config.MAX_SCHEDULE_ELAPSED_MINUTES + 1))
  }
  assert.strictEqual(load('src/shared/preferences.ts').PRIORITIES, taskPriorities)
})

test('routine validation uses the shared frequencies, units and item states', () => {
  const item = {
    id: randomUUID(),
    content: content(),
    frequency: 'once',
    interval: 1,
    unit: 'minutes',
    weekdays: [],
    dailyTime: config.DEFAULT_SCHEDULE_TIME,
    status: 'active',
    nextRunAt: null,
    addedAt: '2030-01-01T00:00:00Z'
  }
  for (const [field, values] of [
    ['frequency', routineFrequencies],
    ['unit', routineFrequencyUnits],
    ['status', routineItemStatuses]
  ]) {
    for (const value of values)
      assert.equal(routineItems([{ ...item, [field]: value }])[0][field], value)
    assert.throws(() => routineItems([{ ...item, [field]: 'invalid' }]))
  }
  for (const state of routineItemStatuses)
    assert.equal(pausedItemStates({ [item.id]: state })[item.id], state)
  assert.throws(() => pausedItemStates({ [item.id]: 'waiting' }))
})

const fixture = await session()
after(fixture.close)
const request = async (path, body) => {
  const response = await fetch(`${fixture.api.baseUrl}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Profile-Id': fixture.profile.id },
    body: JSON.stringify(body)
  })
  const payload = await response.json()
  return { status: response.status, payload }
}

test('HTTP controllers preserve name, title, description and avatar boundaries', async () => {
  for (const path of ['/tasks', '/workspace/tasks']) {
    const good = await request(path, {
      title: 't'.repeat(config.MAX_TASK_TITLE_LENGTH),
      description: 'd'.repeat(config.MAX_TASK_DESCRIPTION_LENGTH)
    })
    assert.equal(good.status, 201, JSON.stringify(good.payload))
    assert.equal(
      (await request(path, { title: 't'.repeat(config.MAX_TASK_TITLE_LENGTH + 1) })).status,
      400
    )
    assert.equal(
      (
        await request(path, {
          title: 'Task',
          description: 'd'.repeat(config.MAX_TASK_DESCRIPTION_LENGTH + 1)
        })
      ).status,
      400
    )
  }
  const template = await request('/task-templates', {
    name: 'n'.repeat(config.MAX_TEMPLATE_NAME_LENGTH),
    ...content()
  })
  assert.equal(template.status, 201)
  const copy = await fixture.data.templates.duplicate(template.payload.data.id)
  const secondCopy = await fixture.data.templates.duplicate(template.payload.data.id)
  assert.ok(copy.name.length <= config.MAX_TEMPLATE_NAME_LENGTH)
  assert.ok(secondCopy.name.length <= config.MAX_TEMPLATE_NAME_LENGTH)
  assert.notEqual(copy.name, secondCopy.name)
  assert.equal(
    (
      await request('/task-templates', {
        name: 'n'.repeat(config.MAX_TEMPLATE_NAME_LENGTH + 1),
        ...content()
      })
    ).status,
    400
  )
  const routine = {
    name: 'r'.repeat(config.MAX_ROUTINE_NAME_LENGTH),
    description: 'd'.repeat(config.MAX_ROUTINE_DESCRIPTION_LENGTH),
    startsAt: '2030-01-01T00:00:00Z',
    endsAt: null,
    runImmediately: false,
    status: 'paused',
    items: []
  }
  assert.equal((await request('/task-routines', routine)).status, 201)
  assert.equal(
    (await request('/task-routines', { ...routine, name: routine.name + 'x' })).status,
    400
  )
  assert.equal(
    (await request('/task-routines', { ...routine, description: routine.description + 'x' }))
      .status,
    400
  )
  assert.equal((await request('/task-routines', { ...routine, status: 'invalid' })).status, 400)
  const avatar =
    'data:image/png;base64,' + Buffer.alloc(config.MAX_PROFILE_AVATAR_SIZE_BYTES).toString('base64')
  assert.ok(avatar.length <= config.MAX_PROFILE_AVATAR_DATA_URL_LENGTH)
  assert.equal(
    (await request('/profiles', { name: 'p'.repeat(config.MAX_PROFILE_NAME_LENGTH), avatar }))
      .status,
    201
  )
  assert.equal(
    (
      await request('/profiles', {
        name: 'p'.repeat(config.MAX_PROFILE_NAME_LENGTH + 1),
        avatar: null
      })
    ).status,
    400
  )
  assert.equal(
    (
      await request('/profiles', {
        name: 'Too large',
        avatar: 'data:image/png;base64,' + 'A'.repeat(config.MAX_PROFILE_AVATAR_DATA_URL_LENGTH)
      })
    ).status,
    400
  )
})
