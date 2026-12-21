import { load } from './helpers/load.mjs'
/* eslint-disable @typescript-eslint/explicit-function-return-type -- JavaScript test runner. */
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { createServer } from 'node:net'
import { after, test } from 'node:test'

const directory = mkdtempSync(join(tmpdir(), 'guil-local-api-'))
const { readApiConfig } = load('src/config/api.ts')
const { startServer } = load('src/server.ts')
const { getPrismaClient } = load('src/prisma/client.ts')
const previousPort = process.env.GUIL_API_PORT
const previousPath = process.env.GUIL_API_USER_DATA_PATH
process.env.GUIL_API_PORT = '0'
process.env.GUIL_API_USER_DATA_PATH = directory
const config = readApiConfig({ userDataPath: directory })

after(() => {
  for (const [key, value] of [
    ['GUIL_API_PORT', previousPort],
    ['GUIL_API_USER_DATA_PATH', previousPath]
  ]) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
  assert.equal(dirname(resolve(directory)), resolve(tmpdir()))
  assert.ok(basename(directory).startsWith('guil-local-api-'))
  rmSync(directory, { recursive: true, force: true })
})

let testProfileId
async function activateTestProfile(api) {
  const created = await fetch(`${api.baseUrl}/profiles`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'API test', avatar: null })
  }).then((response) => response.json())
  testProfileId = created.data.id
  const activated = await fetch(`${api.baseUrl}/profiles/${testProfileId}/activate`, {
    method: 'POST'
  })
  assert.equal(activated.status, 200, await activated.text())
}

test('API deploys the initial migration to a new database, handles errors and releases its port', async () => {
  assert.equal(existsSync(config.databasePath), false)
  const api = await startServer(config)
  await activateTestProfile(api)
  try {
    const url = new URL(api.baseUrl)
    assert.equal(url.hostname, config.host)
    assert.ok(Number(url.port) > 0)
    assert.equal(getPrismaClient(), getPrismaClient())
    const response = await fetch(`${api.baseUrl}/health`, { headers: { Origin: 'null' } })
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('access-control-allow-origin'), 'null')
    assert.deepEqual(await response.json(), { data: { status: 'ok' } })
    assert.equal(existsSync(config.databasePath), true)
    assert.equal(config.databasePath, join(directory, 'api', 'guil.sqlite'))
    const denied = await fetch(`${api.baseUrl}/health`, {
      headers: { Origin: 'https://example.com' }
    })
    assert.equal(denied.status, 403)
    assert.equal(denied.headers.has('access-control-allow-origin'), false)
    const preflight = await fetch(`${api.baseUrl}/health`, {
      method: 'OPTIONS',
      headers: { Origin: 'null', 'Access-Control-Request-Method': 'GET' }
    })
    assert.equal(preflight.status, 204)
    const missing = await fetch(`${api.baseUrl}/missing`)
    assert.equal(missing.status, 404)
    assert.deepEqual(await missing.json(), {
      error: { code: 'NOT_FOUND', message: 'Rota não encontrada.' }
    })
    const malformed = await fetch(`${api.baseUrl}/missing`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{'
    })
    assert.equal(malformed.status, 400)
    assert.deepEqual(await malformed.json(), {
      error: { code: 'BAD_REQUEST', message: 'Requisição ou JSON inválido.' }
    })
  } finally {
    await api.close()
    await api.close()
  }
  await assert.rejects(fetch(`${api.baseUrl}/health`, { signal: AbortSignal.timeout(2000) }))
})

test('an occupied port rejects startup and a configured dev origin is the only accepted origin', async () => {
  const occupied = createServer()
  await new Promise((resolve) => occupied.listen(0, config.host, resolve))
  try {
    await assert.rejects(startServer({ ...config, port: occupied.address().port }), {
      code: 'EADDRINUSE'
    })
  } finally {
    await new Promise((resolve) => occupied.close(resolve))
  }
  const rendererUrl = 'http://localhost:5173'
  const api = await startServer({ ...config, rendererOrigin: rendererUrl })
  try {
    const allowed = await fetch(`${api.baseUrl}/health`, { headers: { Origin: rendererUrl } })
    assert.equal(allowed.status, 200)
    assert.equal(allowed.headers.get('access-control-allow-origin'), rendererUrl)
    const denied = await fetch(`${api.baseUrl}/health`, { headers: { Origin: 'null' } })
    assert.equal(denied.status, 403)
  } finally {
    await api.close()
  }
})

test('config rejects invalid ports and relative CLI userData overrides', () => {
  for (const port of ['-1', '65536', '1.5', '', 'abc']) {
    process.env.GUIL_API_PORT = port
    assert.throws(
      () => readApiConfig({ isPackaged: true, userDataPath: directory }),
      /GUIL_API_PORT/
    )
  }
  process.env.GUIL_API_PORT = '0'
  process.env.GUIL_API_USER_DATA_PATH = 'relative-userData'
  assert.throws(() => readApiConfig(), /absoluto/)
  delete process.env.GUIL_API_USER_DATA_PATH
  const production = readApiConfig({ isPackaged: true, userDataPath: directory })
  assert.equal(production.databasePath, join(directory, 'api', 'guil.sqlite'))
  assert.equal(production.environment, 'production')
})

test('every entity supports REST CRUD against a migrated SQLite database', async () => {
  const api = await startServer(config)
  await activateTestProfile(api)
  async function request(path, method = 'GET', body, expected = 200) {
    const response = await fetch(`${api.baseUrl}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        Origin: 'null',
        'X-Profile-Id': testProfileId
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) })
    })
    const result = await response.json()
    assert.equal(response.status, expected, `${method} ${path}: ${JSON.stringify(result)}`)
    if (expected < 400) {
      assert.deepEqual(Object.keys(result), ['data'])
      return result.data
    }
    assert.equal(typeof result.error.code, 'string')
    assert.equal(typeof result.error.message, 'string')
    return result.error
  }
  try {
    const statuses = await request('/task-statuses')
    assert.equal(statuses.length, 5)
    assert.equal(statuses.filter((status) => status.isInitial).length, 1)
    await request('/settings', 'POST', { key: 'test.setting', value: { enabled: true } }, 201)
    assert.deepEqual((await request('/settings/test.setting')).value, { enabled: true })
    await request('/settings/test.setting', 'PUT', { value: null })
    assert.equal((await request('/settings/test.setting')).value, null)
    assert.equal((await request('/settings?key=test.setting')).length, 1)
    await request('/settings/test.setting', 'DELETE')
    await request('/settings/test.setting', 'GET', undefined, 404)

    await request('/task-statuses', 'POST', { name: 'Review', color: '#123456' }, 201)
    await request('/task-statuses/Review', 'PUT', { name: 'Reviewed' })
    assert.equal((await request('/task-statuses/Reviewed')).name, 'Reviewed')
    await request('/task-statuses/Reviewed', 'DELETE')
    await request('/task-statuses/Reviewed', 'GET', undefined, 404)

    const task = await request(
      '/workspaces/general/tasks',
      'POST',
      { title: 'Study', completeWhenSubtasksComplete: true },
      201
    )
    await request(`/tasks/${task.id}`, 'PUT', { title: 'Study updated' })
    assert.equal((await request(`/tasks/${task.id}`)).title, 'Study updated')
    const childView = await request(
      '/workspaces/general/tasks',
      'POST',
      { title: 'Chapter', parentTaskId: task.id },
      201
    )
    assert.equal(childView.id, task.id)
    const child = childView.subtasks[0]
    await request(
      '/workspaces/general/tasks',
      'POST',
      { title: 'Invalid nested child', parentTaskId: child.id },
      400
    )
    await request(`/tasks/${child.id}/done`, 'PATCH')
    assert.ok((await request(`/tasks/${task.id}`)).completedAt)
    await request(`/tasks/${task.id}/pending`, 'PATCH')
    assert.equal((await request(`/tasks/${task.id}`)).completedAt, null)
    assert.ok(
      (await request('/tasks/pending?workspaceId=general')).some((item) => item.id === task.id)
    )

    const tag = await request('/tags', 'POST', { name: 'School', color: '#ABCDEF' }, 201)
    await request(`/tags/${tag.id}`, 'PUT', { name: 'School updated' })
    assert.equal((await request(`/tags/${tag.id}`)).color, '#abcdef')
    await request('/tags', 'POST', { name: 'SCHOOL UPDATED', color: '#123456' }, 409)
    const tag2 = await request('/tags', 'POST', { name: 'Work', color: '#112233' }, 201)
    await request('/task-tags', 'POST', { taskId: task.id, tagId: tag.id }, 201)
    let link = `/task-tags/${task.id}/${tag.id}`
    assert.equal((await request(link)).tagId, tag.id)
    await request(link, 'PUT', { tagId: tag2.id })
    link = `/task-tags/${task.id}/${tag2.id}`
    assert.equal((await request(`/task-tags?taskId=${task.id}`)).length, 1)
    await request(link, 'DELETE')
    await request(link, 'GET', undefined, 404)

    const session = await request(
      '/time-entries',
      'POST',
      { taskId: task.id, startedAt: '2026-01-01T10:00:00Z', endedAt: '2026-01-01T11:00:00Z' },
      201
    )
    await request(`/time-entries/${session.id}`, 'PUT', { endedAt: '2026-01-01T12:00:00Z' })
    assert.equal((await request(`/time-entries/${session.id}`)).endedAt, '2026-01-01T12:00:00.000Z')
    const adjustment = await request(
      '/time-adjustments',
      'POST',
      { taskId: task.id, seconds: 60 },
      201
    )
    await request(`/time-adjustments/${adjustment.id}`, 'PUT', { seconds: 90 })
    assert.equal((await request(`/time-adjustments/${adjustment.id}`)).seconds, 90)

    const activeResponses = await Promise.all(
      [1, 2].map(() =>
        fetch(`${api.baseUrl}/time-entries`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Profile-Id': testProfileId },
          body: JSON.stringify({
            taskId: task.id,
            startedAt: new Date(Date.now() - 1000).toISOString()
          })
        })
      )
    )
    assert.deepEqual(activeResponses.map((response) => response.status).sort(), [201, 409])
    const started = await activeResponses.find((response) => response.status === 201).json()
    await request(`/tasks/${task.id}/done`, 'PATCH')
    assert.ok((await request(`/time-entries/${started.data.id}`)).endedAt)
    await request(`/time-entries/${started.data.id}`, 'DELETE')
    await request(
      '/workspaces/general/tasks',
      'POST',
      { title: 'Invalid date', startAt: '2026-02-30T00:00:00Z' },
      400
    )

    const content = {
      title: 'Template task',
      description: '',
      estimatedSeconds: null,
      priority: null,
      tagIds: [tag.id],
      subtasks: [{ title: 'Read' }],
      startScheduleMode: null,
      startDayOffset: null,
      startFixedTime: null,
      startElapsedMinutes: null,
      dueScheduleMode: null,
      dueDayOffset: null,
      dueFixedTime: null,
      dueElapsedMinutes: null
    }
    const template = await request('/task-templates', 'POST', { name: 'Template', ...content }, 201)
    await request(`/task-templates/${template.id}`, 'PUT', { name: 'Template updated' })
    assert.equal((await request(`/task-templates/${template.id}`)).name, 'Template updated')
    const itemId = randomUUID()
    const routine = await request(
      '/task-routines',
      'POST',
      {
        name: 'Daily',
        startsAt: '2026-01-01T09:00:00Z',
        status: 'paused',
        items: [
          {
            id: itemId,
            content,
            frequency: 'once',
            interval: 1,
            unit: 'days',
            weekdays: [],
            dailyTime: '09:00',
            status: 'paused',
            nextRunAt: null,
            addedAt: '2026-01-01T09:00:00Z'
          }
        ]
      },
      201
    )
    await request(`/task-routines/${routine.id}`, 'PUT', { name: 'Daily updated' })
    assert.equal((await request(`/task-routines/${routine.id}`)).name, 'Daily updated')
    const occurrenceAt = '2026-01-01T09:00:00.000Z'
    const executionPath = `/routine-executions/${itemId}/${encodeURIComponent(occurrenceAt)}`
    await request(
      '/routine-executions',
      'POST',
      { itemId, occurrenceAt, taskId: task.id, completedAt: '2026-01-01T09:01:00Z' },
      201
    )
    await request(executionPath, 'PUT', { completedAt: null, taskId: null, error: 'Failed' })
    assert.equal((await request(executionPath)).error, 'Failed')
    await request(executionPath, 'DELETE')
    await request(executionPath, 'GET', undefined, 404)

    for (const path of [
      '/workspaces/general/tasks',
      '/tags',
      '/time-entries',
      '/time-adjustments',
      '/task-templates',
      '/task-routines',
      '/routine-executions'
    ]) {
      assert.ok(Array.isArray(await request(path)))
    }
    await request('/tasks/not-an-id', 'GET', undefined, 400)
    await request(`/tasks/${randomUUID()}`, 'GET', undefined, 404)
    await request('/workspaces/general/tasks', 'POST', { title: '' }, 400)
    await request('/workspaces/general/tasks', 'POST', { title: 'Injection', where: {} }, 400)
    await request(
      '/workspaces/general/tasks',
      'POST',
      { title: 'Bad dates', startAt: '2026-01-02T00:00:00Z', dueAt: '2026-01-01T00:00:00Z' },
      400
    )
    await request('/time-adjustments', 'POST', { taskId: task.id, seconds: 0 }, 400)
    await request(
      '/task-statuses',
      'POST',
      { name: 'Invalid roles', color: '#123456', isInitial: true, isCompleted: true },
      400
    )
    await request(
      `/task-statuses/${encodeURIComponent(statuses.find((item) => item.isInitial).name)}`,
      'DELETE',
      undefined,
      409
    )

    await request(`/tags/${tag.id}`, 'DELETE')
    assert.deepEqual((await request(`/task-templates/${template.id}`)).tagIds, [])
    assert.deepEqual((await request(`/task-routines/${routine.id}`)).items[0].content.tagIds, [])
    await request(`/tags/${tag.id}`, 'GET', undefined, 404)
    await request(`/time-entries/${session.id}`, 'DELETE')
    await request(`/time-entries/${session.id}`, 'GET', undefined, 404)
    await request(`/time-adjustments/${adjustment.id}`, 'DELETE')
    await request(`/time-adjustments/${adjustment.id}`, 'GET', undefined, 404)
    await request(`/task-templates/${template.id}`, 'DELETE')
    await request(`/task-templates/${template.id}`, 'GET', undefined, 404)
    await request(`/task-routines/${routine.id}`, 'DELETE')
    await request(`/task-routines/${routine.id}`, 'GET', undefined, 404)
    await request(`/tasks/${task.id}`, 'DELETE')
    await request(`/tasks/${task.id}`, 'GET', undefined, 404)
    await request(`/tasks/${child.id}`, 'GET', undefined, 404)
    await request(`/tags/${tag2.id}`, 'DELETE')
  } finally {
    await api.close()
  }
})

test('profile CRUD preserves isolated databases, pauses timers and rejects stale requests', async () => {
  const api = await startServer(config)
  async function call(path, method = 'GET', value, profileId, expected = 200) {
    const response = await fetch(`${api.baseUrl}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(profileId ? { 'X-Profile-Id': profileId } : {})
      },
      ...(value === undefined ? {} : { body: JSON.stringify(value) })
    })
    const result = await response.json()
    assert.equal(response.status, expected, JSON.stringify(result))
    return result.data
  }
  try {
    const first = await call('/profiles', 'POST', { name: 'First', avatar: null }, null, 201)
    const second = await call('/profiles', 'POST', { name: 'Second', avatar: null }, null, 201)
    await call(`/profiles/${first.id}/activate`, 'POST')
    const task = await call(
      '/workspaces/general/tasks',
      'POST',
      { title: 'Private' },
      first.id,
      201
    )
    await call('/settings', 'POST', { key: 'isolated', value: 'first' }, first.id, 201)
    await call(
      '/time-entries',
      'POST',
      { taskId: task.id, startedAt: new Date(Date.now() - 1000).toISOString() },
      first.id,
      201
    )
    await call(`/profiles/${second.id}/activate`, 'POST')
    await call('/workspaces/general/tasks', 'GET', undefined, first.id, 409)
    assert.equal((await call('/workspaces/general/tasks', 'GET', undefined, second.id)).length, 0)
    assert.equal((await call('/settings', 'GET', undefined, second.id)).length, 0)
    await call(`/profiles/${second.id}`, 'PUT', { name: 'Renamed', avatar: null })
    await call(`/profiles/${first.id}/activate`, 'POST')
    assert.equal(
      (await call('/workspaces/general/tasks', 'GET', undefined, first.id))[0].title,
      'Private'
    )
    assert.equal((await call('/settings/isolated', 'GET', undefined, first.id)).value, 'first')
    assert.ok((await call('/time-entries', 'GET', undefined, first.id))[0].endedAt)
    await call('/profiles/leave', 'POST')
    await call('/workspaces/general/tasks', 'GET', undefined, first.id, 409)
    assert.equal(await call(`/profiles/${first.id}/tasks`, 'DELETE'), 1)
    await call(`/profiles/${first.id}`, 'DELETE')
    assert.equal(
      (await call('/profiles')).find((item) => item.id === first.id),
      undefined
    )
    await call(`/profiles/${second.id}`, 'DELETE')
  } finally {
    await api.close()
  }
})
