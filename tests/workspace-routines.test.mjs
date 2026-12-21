/* eslint-disable @typescript-eslint/explicit-function-return-type -- HTTP flow tests. */
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { test } from 'node:test'
import { load } from './helpers/load.mjs'

const content = (title) => ({
  title,
  description: 'Description',
  priority: null,
  estimatedSeconds: 120,
  tagIds: [],
  subtasks: [{ title: `${title} child` }],
  startScheduleMode: null,
  startDayOffset: null,
  startFixedTime: null,
  startElapsedMinutes: null,
  dueScheduleMode: null,
  dueDayOffset: null,
  dueFixedTime: null,
  dueElapsedMinutes: null
})

test('routines choose a workspace, generate there and lock their target workspace', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'guil-workspace-routines-'))
  const config = load('src/config/api.ts').readApiConfig({ userDataPath: directory })
  const api = await load('src/server.ts').startServer({ ...config, port: 0 })
  const routines = load('src/services/taskRoutine.service.ts')
  const { exclusive } = load('src/services/profileSession.ts')
  let profileId
  async function request(path, method = 'GET', body, expected = 200) {
    const response = await fetch(`${api.baseUrl}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        Origin: 'null',
        'X-Profile-Id': profileId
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
  async function createWorkspace(name, icon) {
    return request('/workspaces', 'POST', { name, icon }, 201)
  }
  try {
    const profile = await request('/profiles', 'POST', { name: 'Routines', avatar: null }, 201)
    profileId = profile.id
    await request(`/profiles/${profileId}/activate`, 'POST')

    const work = await createWorkspace('Trabalho', 'Briefcase')
    const school = await createWorkspace('Escola', 'GraduationCap')
    const extra = await createWorkspace('Extra', 'Home')
    const startsAt = new Date(Date.now() + 3_600_000)
    const startsAtIso = startsAt.toISOString()

    // Legacy clients omitting workspaceId continue to use Geral.
    const legacy = await request(
      '/task-routines',
      'POST',
      { name: 'Legacy create', startsAt: startsAtIso, items: [] },
      201
    )
    assert.equal(legacy.workspaceId, 'general')
    const savedLegacyId = randomUUID()
    const savedLegacy = await request('/task-routines/save', 'POST', {
      id: savedLegacyId,
      name: 'Legacy save',
      startsAt: startsAtIso,
      runImmediately: false,
      status: 'paused',
      items: []
    })
    assert.equal(savedLegacy.workspaceId, 'general')

    for (const workspaceId of ['', null, randomUUID()])
      await request(
        '/task-routines',
        'POST',
        { workspaceId, name: 'Invalid', startsAt: startsAtIso, items: [] },
        400
      )
    for (const workspaceId of ['', null, randomUUID()])
      await request(
        '/task-routines/save',
        'POST',
        {
          id: randomUUID(),
          workspaceId,
          name: 'Invalid save',
          startsAt: startsAtIso,
          items: []
        },
        400
      )
    for (const workspaceId of ['', null, randomUUID()])
      await request(`/task-routines/${legacy.id}`, 'PUT', { workspaceId }, 400)
    assert.equal((await request(`/task-routines/${legacy.id}`)).workspaceId, 'general')

    const mainItemId = randomUUID()
    const main = await request(
      '/task-routines',
      'POST',
      {
        workspaceId: work.id,
        name: 'Rotina principal',
        startsAt: startsAtIso,
        runImmediately: true,
        items: [
          {
            id: mainItemId,
            content: content('Tarefa recorrente'),
            frequency: 'recurring',
            interval: 24,
            unit: 'hours',
            weekdays: [],
            dailyTime: '09:00',
            status: 'active',
            nextRunAt: null,
            addedAt: startsAtIso
          }
        ]
      },
      201
    )
    assert.equal(main.workspaceId, work.id)
    assert.equal('workspaceId' in main.items[0], false)
    assert.equal('workspaceId' in main.items[0].content, false)

    const allRoutines = await request('/task-routines')
    assert.equal(allRoutines.length, 3)
    assert.equal(allRoutines.find((item) => item.id === main.id).workspaceId, work.id)
    assert.equal(allRoutines.find((item) => item.id === legacy.id).workspaceId, 'general')

    let summaries = (await request('/workspaces')).workspaces
    assert.equal(summaries.find((item) => item.id === work.id).routineCount, 1)
    assert.equal(summaries.find((item) => item.id === 'general').routineCount, 2)
    const editBlocked = await request(`/workspaces/${work.id}`, 'PUT', { name: 'No' }, 409)
    assert.match(editBlocked.message, /rotina/)
    const deleteBlocked = await request(`/workspaces/${work.id}`, 'DELETE', undefined, 409)
    assert.match(deleteBlocked.message, /rotina/)
    await request('/workspaces/general', 'PUT', { name: 'No' }, 409)
    await request('/workspaces/general', 'DELETE', undefined, 409)

    const schoolExisting = await request(
      `/workspaces/${school.id}/tasks`,
      'POST',
      { title: 'Existing school task' },
      201
    )
    const firstRun = new Date(startsAt.getTime() + 60_000)
    await exclusive(() => routines.processDue(firstRun))
    let workTasks = await request(`/workspaces/${work.id}/tasks`)
    assert.equal(workTasks.length, 1)
    assert.equal(workTasks[0].title, 'Tarefa recorrente')
    assert.equal(workTasks[0].workspaceId, work.id)
    assert.equal(workTasks[0].subtasks[0].workspaceId, work.id)
    assert.deepEqual(await request('/workspaces/general/tasks'), [])
    assert.deepEqual(
      (await request(`/workspaces/${school.id}/tasks`)).map((task) => task.title),
      ['Existing school task']
    )
    const firstGeneratedTaskId = workTasks[0].id

    // Changing the routine destination affects only future occurrences.
    const redirected = await request(`/task-routines/${main.id}`, 'PUT', {
      workspaceId: school.id
    })
    assert.equal(redirected.workspaceId, school.id)
    const renamed = await request(`/task-routines/${main.id}`, 'PUT', {
      name: 'Rotina renomeada'
    })
    assert.equal(renamed.workspaceId, school.id)
    assert.equal(renamed.name, 'Rotina renomeada')
    workTasks = await request(`/workspaces/${work.id}/tasks`)
    assert.equal(workTasks.length, 1)
    assert.equal(workTasks[0].id, firstGeneratedTaskId)
    assert.equal(workTasks[0].workspaceId, work.id)

    summaries = (await request('/workspaces')).workspaces
    assert.equal(summaries.find((item) => item.id === work.id).routineCount, 0)
    assert.equal(summaries.find((item) => item.id === school.id).routineCount, 1)
    const editedWork = await request(`/workspaces/${work.id}`, 'PUT', {
      description: 'Agora liberado'
    })
    assert.equal(editedWork.description, 'Agora liberado')
    await request(`/workspaces/${school.id}`, 'PUT', { name: 'Bloqueada' }, 409)
    await request(`/workspaces/${school.id}`, 'DELETE', undefined, 409)

    const nextOccurrence = new Date(startsAt.getTime() + 86_400_000 + 60_000)
    await exclusive(() => routines.processDue(nextOccurrence))
    const schoolTasks = await request(`/workspaces/${school.id}/tasks`)
    assert.deepEqual(
      schoolTasks.map((task) => task.title),
      ['Existing school task', 'Tarefa recorrente']
    )
    const redirectedTask = schoolTasks.find((task) => task.title === 'Tarefa recorrente')
    assert.equal(redirectedTask.workspaceId, school.id)
    assert.equal(redirectedTask.subtasks[0].workspaceId, school.id)
    assert.notEqual(redirectedTask.id, firstGeneratedTaskId)
    workTasks = await request(`/workspaces/${work.id}/tasks`)
    assert.deepEqual(
      workTasks.map((task) => task.id),
      [firstGeneratedTaskId]
    )
    assert.equal(schoolExisting.workspaceId, school.id)

    // The old workspace is now free and its remaining tasks cascade on deletion.
    assert.equal((await request(`/workspaces/${work.id}`, 'DELETE')).deletedTaskCount, 2)

    // Deleting the routine unlocks its current destination.
    await request(`/task-routines/${main.id}`, 'DELETE')
    summaries = (await request('/workspaces')).workspaces
    assert.equal(summaries.find((item) => item.id === school.id).routineCount, 0)
    await request(`/workspaces/${school.id}`, 'PUT', { name: 'Escola liberada' })

    // /save forwards workspaceId and an omitted field preserves the current target.
    const saveId = randomUUID()
    const saved = await request('/task-routines/save', 'POST', {
      id: saveId,
      workspaceId: extra.id,
      name: 'Saved explicit',
      startsAt: startsAtIso,
      runImmediately: false,
      status: 'paused',
      items: []
    })
    assert.equal(saved.workspaceId, extra.id)
    await request(`/workspaces/${extra.id}`, 'DELETE', undefined, 409)
    const savedWithoutWorkspace = await request('/task-routines/save', 'POST', {
      id: saveId,
      name: 'Saved preserved',
      startsAt: startsAtIso,
      runImmediately: false,
      status: 'paused',
      items: []
    })
    assert.equal(savedWithoutWorkspace.workspaceId, extra.id)
    assert.equal(savedWithoutWorkspace.name, 'Saved preserved')
    await request('/task-routines/save', 'POST', {
      id: saveId,
      workspaceId: 'general',
      name: 'Saved moved back',
      startsAt: startsAtIso,
      runImmediately: false,
      status: 'paused',
      items: []
    })
    await request(`/workspaces/${extra.id}`, 'DELETE')
    await request(`/workspaces/${school.id}`, 'DELETE')
    assert.ok((await request('/workspaces')).workspaces.some((item) => item.id === 'general'))
  } finally {
    await api.close()
    assert.equal(dirname(resolve(directory)), resolve(tmpdir()))
    assert.ok(basename(directory).startsWith('guil-workspace-routines-'))
    rmSync(directory, { recursive: true, force: true })
  }
})
