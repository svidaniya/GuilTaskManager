/* eslint-disable @typescript-eslint/explicit-function-return-type -- HTTP routine tests. */
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { randomUUID } from 'node:crypto'
import { session, content } from './helpers/session.mjs'
import { load } from './helpers/load.mjs'
const fixture = await session()
const { data } = fixture
after(fixture.close)
const engine = load('src/services/taskRoutine.service.ts')
const { exclusive } = load('src/services/profileSession.ts')
const processAt = (date) => exclusive(() => engine.processDue(new Date(date)))
const future = () => new Date(Date.now() + 86400000)
const add = (date, minutes) => new Date(date.getTime() + minutes * 60000)
function item(title, at, patch = {}) {
  return {
    id: randomUUID(),
    content: content(title),
    frequency: 'recurring',
    interval: 1,
    unit: 'minutes',
    weekdays: [],
    dailyTime: '09:00',
    status: 'active',
    nextRunAt: null,
    addedAt: at.toISOString(),
    ...patch
  }
}
function routine(name, at, items, patch = {}) {
  return {
    id: randomUUID(),
    name,
    description: '',
    startsAt: at.toISOString(),
    endsAt: null,
    runImmediately: true,
    status: 'active',
    items,
    ...patch
  }
}
const generated = async (title) => (await data.tasks.list()).filter((task) => task.title === title)
const current = async (id) => (await data.routines.list()).find((entry) => entry.id === id)

test('independent frequencies recover overdue occurrences without duplicates', async () => {
  const at = future()
  const saved = await data.routines.save(
    routine('Independent', at, [item('Minute', at), item('Hour', at, { unit: 'hours' })])
  )
  await processAt(add(at, 2))
  assert.equal((await generated('Minute')).length, 3)
  assert.equal((await generated('Hour')).length, 1)
  await processAt(add(at, 2))
  assert.equal((await generated('Minute')).length, 3)
  await data.routines.delete(saved.id)
})
test('failed occurrences retry transactionally without duplicating successful siblings', async () => {
  const at = future()
  const saved = await data.routines.save(
    routine('Retry', at, [
      item('Fail once', at, { frequency: 'once' }),
      item('Successful', at, { frequency: 'once' })
    ])
  )
  const model = load('src/models/task.model.ts'),
    create = model.create
  let failed = false
  model.create = async (input) => {
    if (input.title === 'Fail once' && !failed) {
      failed = true
      throw new Error('Temporary failure')
    }
    return create(input)
  }
  try {
    await processAt(at)
  } finally {
    model.create = create
  }
  assert.equal((await current(saved.id)).status, 'failed')
  assert.equal((await generated('Successful')).length, 1)
  await processAt(at)
  assert.equal((await generated('Fail once')).length, 1)
  assert.equal((await generated('Successful')).length, 1)
  assert.equal((await current(saved.id)).status, 'ended')
  await data.routines.delete(saved.id)
})
test('one-time generation and the inclusive routine deadline survive repeated processing', async () => {
  const at = future()
  const saved = await data.routines.save(
    routine(
      'Inclusive',
      at,
      [item('Only once', at, { frequency: 'once' }), item('Until end', at)],
      { endsAt: add(at, 2).toISOString() }
    )
  )
  await processAt(add(at, 3))
  assert.equal((await generated('Only once')).length, 1)
  assert.equal((await generated('Until end')).length, 3)
  assert.equal((await current(saved.id)).status, 'ended')
  await processAt(add(at, 3))
  assert.equal((await generated('Until end')).length, 3)
  await data.routines.delete(saved.id)
})
test('pause and item pause keep siblings independent and resume into the future', async () => {
  const at = future(),
    first = item('Paused item', at),
    second = item('Sibling', at)
  const saved = await data.routines.save(routine('Pausing', at, [first, second]))
  await data.routines.setPaused(saved.id, true, first.id)
  let value = await current(saved.id)
  assert.equal(value.items[0].status, 'paused')
  assert.equal(value.items[1].status, 'active')
  await data.routines.setPaused(saved.id, false, first.id)
  value = await current(saved.id)
  assert.ok(Date.parse(value.items[0].nextRunAt) > Date.now())
  await data.routines.setPaused(saved.id, true)
  await processAt(add(at, 3))
  assert.equal((await generated('Paused item')).length, 0)
  await data.routines.setPaused(saved.id, false)
  assert.ok(
    (await current(saved.id)).items.every((entry) => Date.parse(entry.nextRunAt) > Date.now())
  )
  await data.routines.delete(saved.id)
})
test('routines persist in their profile and can receive items after creation', async () => {
  const at = future()
  const saved = await data.routines.save(routine('Initially empty', at, []))
  await data.routines.save({
    ...saved,
    status: 'active',
    items: [item('Later', at, { frequency: 'once' })]
  })
  await data.profiles.leave()
  await data.profiles.activate(fixture.profile.id)
  assert.equal((await current(saved.id)).items.length, 1)
  const other = await data.profiles.save({ name: 'Other', avatar: null })
  await data.profiles.activate(other.id)
  await processAt(at)
  assert.equal((await data.tasks.list()).length, 0)
  await data.profiles.activate(fixture.profile.id)
  await processAt(add(at, 1))
  assert.equal((await generated('Later')).length, 1)
  await data.routines.delete(saved.id)
})
test('generated dates use the occurrence and template edits do not modify saved items', async () => {
  const at = future()
  const value = {
    ...content('Dates'),
    startScheduleMode: 'after',
    startDayOffset: 0,
    startElapsedMinutes: 30,
    dueScheduleMode: 'after',
    dueDayOffset: 1,
    dueElapsedMinutes: 15
  }
  const template = await data.templates.save({ name: 'Dates template', content: value })
  const saved = await data.routines.save(
    routine('Dates', at, [{ ...item('Dates', at, { frequency: 'once' }), content: value }])
  )
  await data.templates.save({ name: template.name, content: content('Changed') }, template.id)
  await processAt(at)
  const task = (await generated('Dates'))[0]
  assert.equal(task.startAt, add(at, 30).toISOString())
  assert.equal(task.dueAt, add(at, 1455).toISOString())
  await data.routines.delete(saved.id)
  await data.templates.delete(template.id)
})
test('daily and weekday occurrences use their local calendar times', async () => {
  const at = future()
  at.setHours(8, 0, 0, 0)
  const expected = new Date(at)
  expected.setHours(9, 30, 0, 0)
  const daily = await data.routines.save(
    routine('Daily', at, [item('Daily time', at, { unit: 'days', dailyTime: '09:30' })], {
      runImmediately: false
    })
  )
  const weekday = await data.routines.save(
    routine(
      'Weekday',
      at,
      [item('Weekday time', at, { unit: 'weekdays', weekdays: [at.getDay()], dailyTime: '09:30' })],
      { runImmediately: false }
    )
  )
  await processAt(add(expected, -1))
  assert.equal((await generated('Daily time')).length, 0)
  await processAt(expected)
  assert.equal((await generated('Daily time')).length, 1)
  assert.equal((await generated('Weekday time')).length, 1)
  await data.routines.delete(daily.id)
  await data.routines.delete(weekday.id)
})
test('future routines wait and inverted terms are rejected', async () => {
  const at = future()
  const value = routine('Future', at, [item('Not yet', at)])
  const saved = await data.routines.save(value)
  assert.equal(saved.status, 'waiting')
  assert.equal((await generated('Not yet')).length, 0)
  await assert.rejects(
    data.routines.save({ ...value, id: randomUUID(), endsAt: add(at, -1).toISOString() })
  )
  await data.routines.delete(saved.id)
})
