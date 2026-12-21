import { load } from './helpers/load.mjs'
/* eslint-disable @typescript-eslint/explicit-function-return-type -- JavaScript test runner. */
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { after, test } from 'node:test'

const directory = mkdtempSync(join(tmpdir(), 'guil-profile-sync-'))
const { readApiConfig } = load('src/config/api.ts')
const { startServer } = load('src/server.ts')
const { DEFAULT_PREFERENCES } = load('src/shared/preferences.ts')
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
  assert.ok(basename(directory).startsWith('guil-profile-sync-'))
  rmSync(directory, { recursive: true, force: true })
})

async function call(api, path, method = 'GET', body, profileId, expected = 200) {
  const response = await fetch(`${api.baseUrl}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(profileId ? { 'X-Profile-Id': profileId } : {})
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  })
  const result = await response.json()
  assert.equal(response.status, expected, `${method} ${path}: ${JSON.stringify(result)}`)
  return expected >= 400 ? result.error : result.data
}

function preferencesWithFiles(musicName, backgroundName) {
  return {
    ...DEFAULT_PREFERENCES,
    theme: 'light',
    workspaceMusicCustomUrl: `guil-music://workspace/${randomUUID()}.mp3`,
    workspaceMusicCustomName: musicName,
    workspaceBackgroundImages: [
      {
        source: `guil-background://workspace/${randomUUID()}.png`,
        name: backgroundName,
        sizeBytes: 12
      }
    ],
    workspaceBackgroundImageIndex: 0
  }
}

test('profile JSON exports, imports in another profile and rejects invalid data without changes', async () => {
  const api = await startServer(config)
  try {
    const avatar = 'data:image/png;base64,iVBORw0KGgo='
    const source = await call(api, '/profiles', 'POST', { name: 'Origem', avatar }, null, 201)
    await call(api, `/profiles/${source.id}/activate`, 'POST')
    const statuses = await call(api, '/task-statuses', 'GET', undefined, source.id)
    const tag = await call(
      api,
      '/tags',
      'POST',
      { name: 'Escola', color: '#ABCDEF' },
      source.id,
      201
    )
    const task = await call(
      api,
      '/workspaces/general/tasks',
      'POST',
      {
        title: 'Estudar',
        description: 'Revisar o capítulo',
        priority: 'Alta',
        estimatedSeconds: 3600,
        startAt: '2026-01-01T10:00:00Z',
        dueAt: '2026-01-01T12:00:00Z'
      },
      source.id,
      201
    )
    const childView = await call(
      api,
      '/workspaces/general/tasks',
      'POST',
      { title: 'Ler resumo', parentTaskId: task.id },
      source.id,
      201
    )
    const child = childView.subtasks[0]
    // PART 2
    await call(api, '/task-tags', 'POST', { taskId: task.id, tagId: tag.id }, source.id, 201)
    await call(
      api,
      '/time-entries',
      'POST',
      { taskId: task.id, startedAt: '2026-01-01T10:00:00Z', endedAt: '2026-01-01T11:00:00Z' },
      source.id,
      201
    )
    await call(api, '/time-adjustments', 'POST', { taskId: task.id, seconds: 60 }, source.id, 201)
    const content = {
      title: 'Modelo de tarefa',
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
    await call(api, '/task-templates', 'POST', { name: 'Modelo', ...content }, source.id, 201)
    const itemId = randomUUID()
    const occurrenceAt = '2026-01-01T09:00:00.000Z'
    await call(
      api,
      '/task-routines',
      'POST',
      {
        name: 'Diária',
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
      source.id,
      201
    )
    await call(
      api,
      '/routine-executions',
      'POST',
      { itemId, occurrenceAt, taskId: task.id, completedAt: '2026-01-01T09:01:00Z' },
      source.id,
      201
    )
    const sourcePreferences = preferencesWithFiles('fonte.mp3', 'fundo.png')
    await call(
      api,
      `/settings/${encodeURIComponent('app.preferences')}/value`,
      'PUT',
      { value: sourcePreferences },
      source.id
    )
    await call(
      api,
      '/settings',
      'POST',
      { key: 'app.custom', value: { enabled: true } },
      source.id,
      201
    )
    // PART 3
    const exported = await call(api, '/profile/export', 'GET', undefined, source.id)
    assert.equal(exported.formatVersion, 1)
    assert.equal(exported.appVersion, config.appVersion)
    assert.equal(exported.profile.name, 'Origem')
    assert.equal(exported.taskStatuses.length, statuses.length)
    assert.equal(exported.tags.length, 1)
    assert.deepEqual(exported.tasks.map((item) => item.title).sort(), ['Estudar', 'Ler resumo'])
    assert.equal(exported.tasks.find((item) => item.id === child.id).parentTaskId, task.id)
    assert.deepEqual(exported.taskTags, [{ taskId: task.id, tagId: tag.id }])
    assert.equal(exported.timeEntries.length, 1)
    assert.equal(exported.timeAdjustments.length, 1)
    assert.equal(exported.taskTemplates.length, 1)
    assert.deepEqual(exported.taskTemplates[0].tagIds, [tag.id])
    assert.equal(exported.routines.length, 1)
    assert.deepEqual(exported.routines[0].items[0].content.tagIds, [tag.id])
    assert.equal(exported.routineExecutions.length, 1)
    assert.equal(exported.settings['app.custom'].enabled, true)
    assert.equal(exported.settings['app.preferences'].workspaceMusicCustomUrl, undefined)
    assert.equal(exported.settings['app.preferences'].workspaceMusicCustomName, undefined)
    assert.equal(exported.settings['app.preferences'].workspaceBackgroundImages, undefined)
    assert.equal(exported.settings['app.preferences'].workspaceBackgroundImageIndex, undefined)
    assert.equal(exported.settings['app.preferences'].theme, 'light')

    const filePath = join(directory, 'api', 'profile-export.json')
    assert.equal(existsSync(filePath), true)
    const fileText = readFileSync(filePath, 'utf8')
    assert.deepEqual(JSON.parse(fileText), exported)
    for (const forbidden of [
      'data:image',
      'guil-music://',
      'guil-background://',
      'file:',
      directory
    ])
      assert.equal(fileText.includes(forbidden), false, `JSON não deve conter ${forbidden}`)

    const target = await call(
      api,
      '/profiles',
      'POST',
      { name: 'Destino', avatar: null },
      null,
      201
    )
    await call(api, `/profiles/${target.id}/activate`, 'POST')
    const targetPreferences = preferencesWithFiles('local.ogg', 'local.jpg')
    await call(
      api,
      `/settings/${encodeURIComponent('app.preferences')}/value`,
      'PUT',
      { value: targetPreferences },
      target.id
    )
    await call(
      api,
      '/settings',
      'POST',
      { key: 'local.only', value: { keep: true } },
      target.id,
      201
    )
    // PART 4
    const summary = await call(api, '/profile/import', 'POST', exported, target.id)
    assert.deepEqual(summary, {
      taskStatuses: exported.taskStatuses.length,
      tags: 1,
      tasks: 2,
      taskTags: 1,
      timeEntries: 1,
      timeAdjustments: 1,
      taskTemplates: 1,
      routines: 1,
      routineExecutions: 1,
      settings: Object.keys(exported.settings).length
    })
    const reexported = await call(api, '/profile/export', 'GET', undefined, target.id)
    for (const key of [
      'taskStatuses',
      'tags',
      'tasks',
      'taskTags',
      'timeEntries',
      'timeAdjustments',
      'taskTemplates',
      'routines',
      'routineExecutions'
    ])
      assert.deepEqual(reexported[key], exported[key], key)
    assert.equal(reexported.profile.name, 'Destino')
    assert.deepEqual(reexported.settings['app.preferences'], exported.settings['app.preferences'])
    assert.deepEqual(reexported.settings['app.custom'], exported.settings['app.custom'])
    assert.deepEqual(reexported.settings['local.only'], { keep: true })

    const storedPreferences = await call(
      api,
      `/settings/${encodeURIComponent('app.preferences')}`,
      'GET',
      undefined,
      target.id
    )
    assert.equal(
      storedPreferences.value.workspaceMusicCustomUrl,
      targetPreferences.workspaceMusicCustomUrl
    )
    assert.equal(storedPreferences.value.workspaceMusicCustomName, 'local.ogg')
    assert.deepEqual(
      storedPreferences.value.workspaceBackgroundImages,
      targetPreferences.workspaceBackgroundImages
    )
    assert.equal(storedPreferences.value.theme, 'light')
    // PART 5
    await call(api, '/profile/import', 'POST', exported, target.id)
    const before = await call(api, '/profile/export', 'GET', undefined, target.id)
    for (const key of [
      'taskStatuses',
      'tags',
      'tasks',
      'taskTags',
      'timeEntries',
      'timeAdjustments',
      'taskTemplates',
      'routines',
      'routineExecutions'
    ])
      assert.deepEqual(before[key], exported[key], `idempotente: ${key}`)

    const invalidVersion = await call(
      api,
      '/profile/import',
      'POST',
      { ...before, formatVersion: 2 },
      target.id,
      400
    )
    assert.equal(invalidVersion.code, 'UNSUPPORTED_FORMAT_VERSION')
    const invalidTask = await call(
      api,
      '/profile/import',
      'POST',
      { ...before, tasks: [{ ...before.tasks[0], title: '' }] },
      target.id,
      400
    )
    assert.equal(invalidTask.code, 'VALIDATION_ERROR')
    const invalidReference = await call(
      api,
      '/profile/import',
      'POST',
      { ...before, taskTags: [{ taskId: randomUUID(), tagId: before.tags[0].id }] },
      target.id,
      400
    )
    assert.equal(invalidReference.code, 'VALIDATION_ERROR')
    const invalidFileSetting = await call(
      api,
      '/profile/import',
      'POST',
      {
        ...before,
        settings: {
          ...before.settings,
          'app.preferences': {
            ...before.settings['app.preferences'],
            workspaceMusicCustomUrl: targetPreferences.workspaceMusicCustomUrl
          }
        }
      },
      target.id,
      400
    )
    assert.equal(invalidFileSetting.code, 'VALIDATION_ERROR')

    const after = await call(api, '/profile/export', 'GET', undefined, target.id)
    for (const key of [
      'taskStatuses',
      'tags',
      'tasks',
      'taskTags',
      'timeEntries',
      'timeAdjustments',
      'taskTemplates',
      'routines',
      'routineExecutions'
    ])
      assert.deepEqual(after[key], before[key], `intacto: ${key}`)
    assert.equal(after.profile.name, 'Destino')
    assert.deepEqual(after.settings['local.only'], { keep: true })
    const unchangedPreferences = await call(
      api,
      `/settings/${encodeURIComponent('app.preferences')}`,
      'GET',
      undefined,
      target.id
    )
    assert.equal(
      unchangedPreferences.value.workspaceMusicCustomUrl,
      targetPreferences.workspaceMusicCustomUrl
    )
    assert.equal(unchangedPreferences.value.workspaceMusicCustomName, 'local.ogg')
  } finally {
    await api.close()
  }
})
