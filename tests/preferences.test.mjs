/* eslint-disable @typescript-eslint/explicit-function-return-type -- HTTP preference tests. */
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { load } from './helpers/load.mjs'
import { session } from './helpers/session.mjs'
const fixture = await session()
const { data } = fixture
after(fixture.close)
const { DEFAULT_PREFERENCES, PREFERENCES_KEY } = load('src/shared/preferences.ts')
const { groupTasks } = load('src/renderer/src/features/tasks/organizeTasks.ts')
const { readablePriorityColor } = load('src/shared/preferenceColors.ts')

test('preferences persist through profile reopen without changing tasks or timers', async () => {
  const task = await data.tasks.create({ title: 'Keep task' })
  await data.tasks.update(task.id, {
    title: task.title,
    priority: 'Alta',
    description: 'Keep description'
  })
  const before = await data.tasks.list()
  await data.tracker.start(task.id)
  const value = {
    ...DEFAULT_PREFERENCES,
    theme: 'light',
    density: 'compact',
    initialView: 'kanban',
    taskOrganization: { field: 'dueAt', direction: 'desc', groupBy: 'tag' }
  }
  await data.storage.set(PREFERENCES_KEY, value)
  assert.deepEqual(await data.tasks.list(), before)
  assert.equal((await data.tracker.get()).active.taskId, task.id)
  await data.profiles.leave()
  await data.profiles.activate(fixture.profile.id)
  assert.deepEqual(await data.storage.get(PREFERENCES_KEY), value)
})
test('invalid preferences are rejected without replacing the saved value', async () => {
  const before = await data.storage.get(PREFERENCES_KEY)
  for (const patch of [{ theme: 'system' }, { initialView: 'unknown' }, { uiSoundsVolume: -1 }]) {
    await assert.rejects(data.storage.set(PREFERENCES_KEY, { ...before, ...patch }))
    assert.deepEqual(await data.storage.get(PREFERENCES_KEY), before)
  }
})
test('Pomodoro can end a timer at its deadline and future endings are rejected', async () => {
  const task = await data.tasks.create({ title: 'Pomodoro' })
  await data.tracker.start(task.id)
  await new Promise((done) => setTimeout(done, 20))
  const end = new Date().toISOString()
  await data.tracker.pause(task.id, end)
  assert.equal((await data.tracker.sessions.list(task.id))[0].endedAt, end)
  await data.tracker.start(task.id)
  await assert.rejects(
    data.tracker.pause(task.id, new Date(Date.now() + 60000).toISOString()),
    /futuro/
  )
  await new Promise((done) => setTimeout(done, 20))
  await data.tracker.pause(task.id)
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
