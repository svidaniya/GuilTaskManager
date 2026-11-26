/* eslint-disable @typescript-eslint/explicit-function-return-type -- HTTP flow tests. */
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve, basename } from 'node:path'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { load } from './helpers/load.mjs'

const content = (title) => ({
  title,
  description: 'Description',
  priority: null,
  estimatedSeconds: 120,
  tagIds: [],
  subtasks: [{ title: 'Child' }],
  startScheduleMode: null,
  startDayOffset: null,
  startFixedTime: null,
  startElapsedMinutes: null,
  dueScheduleMode: null,
  dueDayOffset: null,
  dueFixedTime: null,
  dueElapsedMinutes: null
})

test('migration uses the renderer HTTP client, one module at a time', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'guil-migration-flows-'))
  const config = load('src/config/api.ts').readApiConfig({ userDataPath: directory })
  const api = await load('src/server.ts').startServer({ ...config, port: 0 })
  const oldWindow = globalThis.window
  globalThis.window = { api: { getApiBaseUrl: async () => api.baseUrl } }
  const { data } = load('src/renderer/src/api/data.ts')
  const routines = load('src/services/taskRoutine.service.ts')
  const { exclusive } = load('src/services/profileSession.ts')
  let first, second, task, tag
  try {
    await t.test('profiles: create, edit, activate, leave, delete and isolate data', async () => {
      first = await data.profiles.save({ name: 'First', avatar: null })
      second = await data.profiles.save({ name: 'Second', avatar: null })
      await data.profiles.save({ name: 'Renamed', avatar: null }, first.id)
      assert.equal(
        (await data.profiles.list()).find((item) => item.id === first.id).name,
        'Renamed'
      )
      await data.profiles.activate(first.id)
      await data.storage.set('isolated', 'first')
      await data.profiles.leave()
      await data.profiles.activate(second.id)
      assert.equal(await data.storage.get('isolated'), null)
      await data.profiles.leave()
      await data.profiles.activate(first.id)
      assert.equal(await data.storage.get('isolated'), 'first')
      const extra = await data.profiles.save({ name: 'Delete', avatar: null })
      await data.profiles.delete(extra.id)
      assert.ok(!(await data.profiles.list()).some((item) => item.id === extra.id))
    })
    await t.test('preferences and Pomodoro: persist, overwrite and remove settings', async () => {
      const preferences = load('src/shared/preferences.ts')
      const value = { ...preferences.DEFAULT_PREFERENCES, theme: 'light' }
      await data.storage.set(preferences.PREFERENCES_KEY, value)
      assert.equal((await data.storage.get(preferences.PREFERENCES_KEY)).theme, 'light')
      await data.storage.set('pomodoro.state', { cycles: 3 })
      await data.storage.set('pomodoro.state', { cycles: 4 })
      assert.deepEqual(await data.storage.get('pomodoro.state'), { cycles: 4 })
      assert.equal(await data.storage.remove('pomodoro.state'), true)
      assert.equal(await data.storage.get('pomodoro.state'), null)
    })
    await t.test('statuses and tags: create, edit, delete and restore defaults', async () => {
      await data.statuses.save({ name: 'Review', color: '#123456' })
      await data.statuses.save({ name: 'Revised', color: '#234567' }, 'Review')
      assert.ok((await data.statuses.list()).some((item) => item.name === 'Revised'))
      await data.statuses.save(
        { ...(await data.statuses.list()).find((item) => item.name === 'Revised'), position: 0 },
        'Revised'
      )
      assert.equal((await data.statuses.list())[0].name, 'Revised')
      await data.statuses.delete('Revised', 'Pendente')
      await data.statuses.save({ name: 'Custom', color: '#123456' })
      assert.equal((await data.statuses.reset()).length, 5)
      await data.tags.save({ name: 'Study', color: '#123456' })
      tag = (await data.tags.list())[0]
      await data.tags.save({ name: 'Study edited', color: '#234567' }, tag.id)
      assert.equal((await data.tags.list())[0].name, 'Study edited')
    })
    await t.test('tasks and subtasks: full flow, tags, status, dates and progress', async () => {
      task = await data.tasks.create({ title: 'Task' })
      await data.tasks.update(task.id, {
        title: 'Edited task',
        tagIds: [tag.id],
        completeWhenSubtasksComplete: true,
        startAt: '2026-01-02T00:00:00Z'
      })
      await data.tasks.update(task.id, { title: 'Edited task', dueAt: '2026-01-01T00:00:00Z' })
      assert.equal((await data.tasks.list())[0].startAt, null)
      const parent = await data.tasks.create({ title: 'Subtask', parentTaskId: task.id })
      assert.equal(parent.id, task.id)
      assert.equal(parent.tags[0].id, tag.id)
      await data.tasks.complete(parent.subtasks[0].id)
      let current = (await data.tasks.list())[0]
      assert.equal(current.subtaskProgress.completed, 1)
      assert.ok(current.completedAt)
      await data.tasks.reopen(task.id)
      await data.tasks.cancel(task.id)
      assert.equal((await data.tasks.list())[0].status, 'Cancelada')
      await data.tasks.reopen(task.id)
      await data.tasks.delete(parent.subtasks[0].id)
      assert.equal((await data.tasks.list())[0].subtasks.length, 0)
    })
    await t.test('tracker: start, pause, sessions CRUD and reset elapsed time', async () => {
      assert.equal((await data.tracker.start(task.id)).active.taskId, task.id)
      await new Promise((done) => setTimeout(done, 20))
      assert.equal((await data.tracker.pause(task.id)).active, null)
      const range = { startedAt: '2026-01-01T10:00:00Z', endedAt: '2026-01-01T11:00:00Z' }
      await data.tracker.sessions.create(task.id, range)
      const session = (await data.tracker.sessions.list(task.id)).find(
        (item) => item.durationSeconds === 3600
      )
      await data.tracker.sessions.update(session.id, { ...range, endedAt: '2026-01-01T12:00:00Z' })
      assert.ok((await data.tracker.get()).totals[task.id] >= 7200)
      await data.tracker.sessions.delete(session.id)
      await data.tracker.reset(task.id)
      assert.equal((await data.tracker.sessions.list(task.id)).length, 0)
    })
    await t.test(
      'templates: create, edit, duplicate, instantiate with children and delete',
      async () => {
        const input = content('Template task')
        input.tagIds = [tag.id]
        const template = await data.templates.save({ name: 'Reusable', content: input })
        await data.templates.save({ name: 'Reusable edited', content: input }, template.id)
        const copy = await data.templates.duplicate(template.id)
        assert.equal(copy.name, 'Reusable edited (cópia)')
        const created = await data.templates.createTask(input)
        assert.equal(created.tags[0].id, tag.id)
        assert.equal(created.subtasks[0].title, 'Child')
        assert.equal(created.estimatedSeconds, 120)
        await data.templates.delete(copy.id)
        await data.templates.delete(template.id)
        assert.equal((await data.templates.list()).length, 0)
      }
    )
    await t.test(
      'routines: save, immediate execution, idempotency, pause, resume and delete',
      async () => {
        const at = new Date(Date.now() - 1000).toISOString()
        const routine = {
          id: randomUUID(),
          name: 'Once',
          description: '',
          startsAt: at,
          endsAt: null,
          runImmediately: true,
          status: 'active',
          items: [
            {
              id: randomUUID(),
              content: content('Automatic task'),
              frequency: 'once',
              interval: 1,
              unit: 'minutes',
              weekdays: [],
              dailyTime: '09:00',
              status: 'active',
              nextRunAt: null,
              addedAt: at
            }
          ]
        }
        const saved = await data.routines.save(routine)
        assert.equal(saved.items[0].status, 'ended')
        const before = (await data.tasks.list()).length
        await exclusive(() => routines.processDue())
        assert.equal((await data.tasks.list()).length, before)
        const future = new Date(Date.now() + 3600000).toISOString()
        const repeat = await data.routines.save({
          ...routine,
          id: randomUUID(),
          name: 'Repeat',
          startsAt: future,
          runImmediately: true,
          items: [
            {
              ...routine.items[0],
              id: randomUUID(),
              frequency: 'recurring',
              unit: 'hours',
              addedAt: future
            }
          ]
        })
        await data.routines.setPaused(repeat.id, true)
        assert.equal(
          (await data.routines.list()).find((item) => item.id === repeat.id).status,
          'paused'
        )
        await data.routines.setPaused(repeat.id, false)
        await data.routines.save({
          ...(await data.routines.list()).find((item) => item.id === repeat.id),
          name: 'Repeat edited'
        })
        await exclusive(() => routines.processDue(new Date(Date.parse(future) + 7200000)))
        const count = (await data.tasks.list()).length
        assert.ok(count > before)
        await exclusive(() => routines.processDue(new Date(Date.parse(future) + 7200000)))
        assert.equal((await data.tasks.list()).length, count)
        await data.routines.delete(repeat.id)
        await data.routines.delete(saved.id)
        assert.equal((await data.routines.list()).length, 0)
      }
    )
    await t.test(
      'profile departure pauses time; deletion keeps other profiles intact',
      async () => {
        await data.tracker.start(task.id)
        await data.profiles.leave()
        await data.profiles.activate(second.id)
        assert.equal((await data.tasks.list()).length, 0)
        await data.profiles.leave()
        await data.profiles.activate(first.id)
        assert.equal((await data.tracker.get()).active, null)
        assert.ok((await data.tasks.list()).length > 0)
        await data.tags.delete(tag.id)
        await data.profiles.leave()
        assert.ok((await data.profiles.deleteAllTasks(first.id)) > 0)
        await data.profiles.delete(first.id)
        await data.profiles.delete(second.id)
        assert.equal((await data.profiles.list()).length, 0)
      }
    )
  } finally {
    await api.close()
    globalThis.window = oldWindow
    assert.equal(dirname(resolve(directory)), resolve(tmpdir()))
    assert.ok(basename(directory).startsWith('guil-migration-flows-'))
    rmSync(directory, { recursive: true, force: true })
  }
})
