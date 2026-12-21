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

test('tasks, templates and reminders are scoped by workspace', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'guil-workspace-tasks-'))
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
  try {
    const profile = await request('/profiles', 'POST', { name: 'Tasks', avatar: null }, 201)
    profileId = profile.id
    await request(`/profiles/${profileId}/activate`, 'POST')

    const work = await request('/workspaces', 'POST', { name: 'Trabalho', icon: 'Briefcase' }, 201)
    const school = await request(
      '/workspaces',
      'POST',
      { name: 'Escola', icon: 'GraduationCap' },
      201
    )
    const routineWorkspace = await request(
      '/workspaces',
      'POST',
      { name: 'Rotinas', icon: 'CalendarDays' },
      201
    )

    const dueAt = '2030-01-02T12:00:00.000Z'
    const workOne = await request(
      `/workspaces/${work.id}/tasks`,
      'POST',
      { title: 'Work one', dueAt },
      201
    )
    assert.equal(workOne.workspaceId, work.id)
    assert.equal(workOne.position, 0)
    const workTwo = await request(
      `/workspaces/${work.id}/tasks`,
      'POST',
      { title: 'Work two' },
      201
    )
    assert.equal(workTwo.position, 1)
    const schoolOne = await request(
      `/workspaces/${school.id}/tasks`,
      'POST',
      { title: 'School one', dueAt },
      201
    )
    assert.equal(schoolOne.workspaceId, school.id)
    assert.equal(schoolOne.position, 0)

    assert.deepEqual(
      (await request(`/workspaces/${work.id}/tasks`)).map((task) => task.title),
      ['Work one', 'Work two']
    )
    assert.deepEqual(
      (await request(`/workspaces/${school.id}/tasks`)).map((task) => task.title),
      ['School one']
    )
    assert.deepEqual(await request('/workspaces/general/tasks'), [])
    await request(`/workspaces/${randomUUID()}/tasks`, undefined, undefined, 404)
    await request(`/workspaces/${randomUUID()}/tasks`, 'POST', { title: 'Nowhere' }, 404)
    await request('/workspaces/not-an-id/tasks', undefined, undefined, 400)

    const workWithChild = await request(
      `/workspaces/${work.id}/tasks`,
      'POST',
      { title: 'Work child', parentTaskId: workOne.id },
      201
    )
    assert.equal(workWithChild.id, workOne.id)
    assert.equal(workWithChild.subtasks.length, 1)
    const workChild = workWithChild.subtasks[0]
    assert.equal(workChild.workspaceId, work.id)
    assert.equal(workChild.parentTaskId, workOne.id)

    const crossCreate = await request(
      `/workspaces/${school.id}/tasks`,
      'POST',
      { title: 'Cross child', parentTaskId: workOne.id },
      400
    )
    assert.match(crossCreate.message, /mesmo workspace/)
    await request(
      '/workspace/tasks',
      'POST',
      { title: 'Old collection', parentTaskId: workOne.id },
      404
    )
    await request('/tasks', 'POST', { title: 'No workspace' }, 404)
    await request('/workspace/tasks', undefined, undefined, 404)

    await request(`/workspace/tasks/${schoolOne.id}`, 'PUT', { parentTaskId: workOne.id }, 400)
    const moveAttempt = await request(
      `/workspace/tasks/${schoolOne.id}`,
      'PUT',
      { title: 'Moved', workspaceId: work.id },
      400
    )
    assert.match(moveAttempt.message, /workspaceId/)
    const editedSchool = await request(`/workspace/tasks/${schoolOne.id}`, 'PUT', {
      title: 'School one edited'
    })
    assert.equal(editedSchool.title, 'School one edited')
    assert.equal(editedSchool.workspaceId, school.id)

    const template = await request(
      '/task-templates',
      'POST',
      { name: 'Global template', ...content('From template') },
      201
    )
    assert.equal('workspaceId' in template, false)
    await request('/task-templates/instantiate', 'POST', content('Missing target'), 400)
    const workInstantiated = await request(
      '/task-templates/instantiate',
      'POST',
      { ...content('From template'), workspaceId: work.id },
      201
    )
    assert.equal(workInstantiated.workspaceId, work.id)
    assert.equal(workInstantiated.subtasks[0].workspaceId, work.id)
    const schoolInstantiated = await request(
      '/task-templates/instantiate',
      'POST',
      { ...content('From template'), workspaceId: school.id },
      201
    )
    assert.equal(schoolInstantiated.workspaceId, school.id)
    assert.equal(schoolInstantiated.subtasks[0].workspaceId, school.id)

    const reminders = await request('/tasks/reminders')
    const reminderWork = reminders.find((task) => task.title === 'Work one')
    const reminderSchool = reminders.find((task) => task.title === 'School one edited')
    assert.equal(reminderWork.workspaceId, work.id)
    assert.equal(reminderWork.workspaceName, 'Trabalho')
    assert.equal(reminderWork.dueAt, dueAt)
    assert.equal(reminderWork.subtasks[0].workspaceId, work.id)
    assert.equal(reminderSchool.workspaceId, school.id)
    assert.equal(reminderSchool.workspaceName, 'Escola')
    assert.ok(
      reminders.some((task) => task.title === 'From template' && task.workspaceId === work.id)
    )
    assert.ok(
      reminders.some((task) => task.title === 'From template' && task.workspaceId === school.id)
    )
    assert.ok(!reminders.some((task) => task.workspaceId === 'general'))

    let summaries = (await request('/workspaces')).workspaces
    assert.equal(summaries.find((item) => item.id === work.id).taskCount, 5)
    assert.equal(summaries.find((item) => item.id === school.id).taskCount, 3)
    assert.equal(summaries.find((item) => item.id === 'general').taskCount, 0)

    // Deleting a task that owns an open timer does not leave an active tracker state behind.
    await request(`/tracker/${schoolOne.id}/start`, 'POST')
    assert.equal((await request('/tracker')).active.taskId, schoolOne.id)
    await request(`/tasks/${schoolOne.id}`, 'DELETE')
    assert.equal((await request('/tracker')).active, null)
    summaries = (await request('/workspaces')).workspaces
    assert.equal(summaries.find((item) => item.id === school.id).taskCount, 2)
    assert.deepEqual(
      (await request(`/workspaces/${school.id}/tasks`)).map((task) => task.title),
      ['From template']
    )

    // Workspace deletion removes its tasks and subtasks without touching other workspaces.
    const deleted = await request(`/workspaces/${school.id}`, 'DELETE')
    assert.equal(deleted.deletedTaskCount, 2)
    const remainingWork = await request(`/workspaces/${work.id}/tasks`)
    assert.deepEqual(
      remainingWork.map((task) => task.title),
      ['Work one', 'Work two', 'From template']
    )

    // Routines generate in the routine's own workspace even though a task endpoint now exists.
    const startsAt = new Date(Date.now() + 3_600_000)
    const routine = await request(
      '/task-routines',
      'POST',
      {
        name: 'Routine target',
        workspaceId: routineWorkspace.id,
        startsAt: startsAt.toISOString(),
        runImmediately: true,
        items: [
          {
            id: randomUUID(),
            content: content('Routine generated'),
            frequency: 'once',
            interval: 1,
            unit: 'minutes',
            weekdays: [],
            dailyTime: '09:00',
            status: 'active',
            nextRunAt: null,
            addedAt: startsAt.toISOString()
          }
        ]
      },
      201
    )
    assert.equal(routine.workspaceId, routineWorkspace.id)
    await exclusive(() => routines.processDue(new Date(startsAt.getTime() + 60_000)))
    const generated = await request(`/workspaces/${routineWorkspace.id}/tasks`)
    assert.equal(generated.length, 1)
    assert.equal(generated[0].title, 'Routine generated')
    assert.equal(generated[0].workspaceId, routineWorkspace.id)
    assert.equal(generated[0].subtasks[0].workspaceId, routineWorkspace.id)
    assert.deepEqual(await request('/workspaces/general/tasks'), [])

    // Moving a task keeps a running tracker attached and appends it to the destination.
    await request(`/tracker/${workTwo.id}/start`, 'POST')
    const movedWorkTwo = await request(`/workspace/tasks/${workTwo.id}/workspace`, 'PATCH', {
      workspaceId: routineWorkspace.id
    })
    assert.equal(movedWorkTwo.workspaceId, routineWorkspace.id)
    assert.equal(movedWorkTwo.position, 1)
    assert.equal((await request('/tracker')).active.taskId, workTwo.id)
    assert.equal((await request(`/tasks/${workTwo.id}`)).workspaceId, routineWorkspace.id)

    // Moving a parent moves its subtasks together, including to Geral.
    const movedGeneral = await request(`/workspace/tasks/${workOne.id}/workspace`, 'PATCH', {
      workspaceId: 'general'
    })
    assert.equal(movedGeneral.workspaceId, 'general')
    assert.equal(movedGeneral.position, 0)
    assert.equal(movedGeneral.subtasks.length, 1)
    assert.equal(movedGeneral.subtasks[0].id, workChild.id)
    assert.equal(movedGeneral.subtasks[0].workspaceId, 'general')
    assert.equal(movedGeneral.subtasks[0].parentTaskId, workOne.id)
    assert.deepEqual(
      (await request('/workspaces/general/tasks')).map((task) => task.id),
      [workOne.id]
    )
    assert.deepEqual(
      (await request(`/workspaces/${routineWorkspace.id}/tasks`)).map((task) => task.title),
      ['Routine generated', 'Work two']
    )
    assert.deepEqual(
      (await request(`/workspaces/${work.id}/tasks`)).map((task) => task.title),
      ['From template']
    )

    const subtaskMove = await request(
      `/workspace/tasks/${workChild.id}/workspace`,
      'PATCH',
      { workspaceId: work.id },
      400
    )
    assert.match(subtaskMove.message, /subtarefa/)
    const sameWorkspace = await request(
      `/workspace/tasks/${workTwo.id}/workspace`,
      'PATCH',
      { workspaceId: routineWorkspace.id },
      400
    )
    assert.match(sameWorkspace.message, /já está neste workspace/)
    await request(
      `/workspace/tasks/${workTwo.id}/workspace`,
      'PATCH',
      { workspaceId: randomUUID() },
      404
    )
    await request(
      `/workspace/tasks/${workTwo.id}/workspace`,
      'PATCH',
      { workspaceId: 'missing' },
      400
    )
    await request(
      `/workspace/tasks/${workTwo.id}`,
      'PUT',
      { title: 'Still blocked', workspaceId: work.id },
      400
    )

    const movedSummaries = (await request('/workspaces')).workspaces
    assert.equal(movedSummaries.find((item) => item.id === work.id).taskCount, 2)
    assert.equal(movedSummaries.find((item) => item.id === routineWorkspace.id).taskCount, 3)
    assert.equal(movedSummaries.find((item) => item.id === 'general').taskCount, 2)
  } finally {
    await api.close()
    assert.equal(dirname(resolve(directory)), resolve(tmpdir()))
    assert.ok(basename(directory).startsWith('guil-workspace-tasks-'))
    rmSync(directory, { recursive: true, force: true })
  }
})
