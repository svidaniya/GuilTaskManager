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
const { PROFILE_ENTITY_KEYS } = load('src/shared/profileEntities.ts')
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
    const work = await call(
      api,
      '/workspaces',
      'POST',
      { name: 'Trabalho', icon: 'Briefcase', description: 'Projetos' },
      source.id,
      201
    )
    const school = await call(
      api,
      '/workspaces',
      'POST',
      { name: 'Escola', icon: 'GraduationCap', description: 'Estudos' },
      source.id,
      201
    )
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
    const workTask = await call(
      api,
      `/workspaces/${work.id}/tasks`,
      'POST',
      { title: 'Projeto' },
      source.id,
      201
    )
    const workChildView = await call(
      api,
      `/workspaces/${work.id}/tasks`,
      'POST',
      { title: 'Subtarefa do projeto', parentTaskId: workTask.id },
      source.id,
      201
    )
    const workChild = workChildView.subtasks[0]
    const schoolTask = await call(
      api,
      `/workspaces/${school.id}/tasks`,
      'POST',
      { title: 'Prova' },
      source.id,
      201
    )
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
    await call(
      api,
      '/task-routines',
      'POST',
      {
        workspaceId: school.id,
        name: 'Rotina escolar',
        startsAt: '2026-01-01T09:00:00Z',
        status: 'paused',
        items: []
      },
      source.id,
      201
    )
    await call(api, '/workspaces/active', 'PUT', { workspaceId: school.id }, source.id)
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
    const board = {
      items: [
        {
          id: 'a',
          type: 'note',
          x: 10,
          y: 20,
          width: 260,
          height: 180,
          color: 'blue',
          label: 'Ideia',
          title: 'Capa',
          text: 'Rascunho',
          url: '',
          entries: []
        }
      ],
      links: []
    }
    await call(api, `/tasks/${task.id}/board`, 'PUT', board, source.id)
    const exported = await call(api, '/profile/export', 'GET', undefined, source.id)
    assert.equal(exported.formatVersion, 3)
    for (const key of PROFILE_ENTITY_KEYS) assert.ok(Array.isArray(exported[key]), key)
    assert.equal(exported.appVersion, config.appVersion)
    assert.equal(exported.profile.name, 'Origem')
    assert.deepEqual(
      exported.workspaces.map((workspace) => workspace.id),
      ['general', work.id, school.id]
    )
    assert.equal(exported.workspaces[0].createdAt, '1970-01-01T00:00:00.000Z')
    assert.equal(exported.workspaces.find((item) => item.id === work.id).isDefault, false)
    assert.equal(exported.taskStatuses.length, statuses.length)
    assert.equal(exported.tags.length, 1)
    assert.deepEqual(exported.tasks.map((item) => item.title).sort(), [
      'Estudar',
      'Ler resumo',
      'Projeto',
      'Prova',
      'Subtarefa do projeto'
    ])
    assert.equal(exported.tasks.find((item) => item.id === task.id).workspaceId, 'general')
    assert.equal(exported.tasks.find((item) => item.id === child.id).parentTaskId, task.id)
    assert.equal(exported.tasks.find((item) => item.id === child.id).workspaceId, 'general')
    assert.equal(exported.tasks.find((item) => item.id === workTask.id).workspaceId, work.id)
    assert.equal(exported.tasks.find((item) => item.id === workChild.id).workspaceId, work.id)
    assert.equal(exported.tasks.find((item) => item.id === schoolTask.id).workspaceId, school.id)
    assert.deepEqual(exported.taskTags, [{ taskId: task.id, tagId: tag.id }])
    assert.equal(exported.taskBoards.length, 1)
    assert.deepEqual(exported.taskBoards[0].content, board)
    assert.equal(exported.timeEntries.length, 1)
    assert.equal(exported.timeAdjustments.length, 1)
    assert.equal(exported.taskTemplates.length, 1)
    assert.deepEqual(exported.taskTemplates[0].tagIds, [tag.id])
    assert.equal(exported.routines.length, 2)
    assert.equal(exported.routines.find((item) => item.name === 'Diária').workspaceId, 'general')
    assert.equal(
      exported.routines.find((item) => item.name === 'Rotina escolar').workspaceId,
      school.id
    )
    assert.deepEqual(
      exported.routines.find((item) => item.name === 'Diária').items[0].content.tagIds,
      [tag.id]
    )
    assert.equal(exported.settings['workspaces.activeId'], school.id)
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
      workspaces: 3,
      taskStatuses: exported.taskStatuses.length,
      tags: 1,
      tasks: 5,
      taskBoards: 1,
      taskTags: 1,
      timeEntries: 1,
      timeAdjustments: 1,
      taskTemplates: 1,
      routines: 2,
      routineExecutions: 1,
      settings: Object.keys(exported.settings).length
    })
    assert.deepEqual(Object.keys(summary), [...PROFILE_ENTITY_KEYS, 'settings'])
    const reexported = await call(api, '/profile/export', 'GET', undefined, target.id)
    for (const key of [
      'workspaces',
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
      'workspaces',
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
      { ...before, formatVersion: 4 },
      target.id,
      400
    )
    assert.equal(invalidVersion.code, 'UNSUPPORTED_FORMAT_VERSION')
    assert.match(invalidVersion.message, /versão mais recente do GuiL \(formato 4\)/)
    assert.match(invalidVersion.message, /Atualize o aplicativo/)
    assert.match(invalidVersion.message, /Nenhum dado foi alterado/)
    const missingVersionPayload = { ...before }
    delete missingVersionPayload.formatVersion
    const invalidMissingVersion = await call(
      api,
      '/profile/import',
      'POST',
      missingVersionPayload,
      target.id,
      400
    )
    assert.equal(invalidMissingVersion.code, 'UNSUPPORTED_FORMAT_VERSION')
    assert.match(invalidMissingVersion.message, /Formato de pacote inválido/)
    assert.doesNotMatch(invalidMissingVersion.message, /Atualize o aplicativo/)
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

    const missingWorkspaces = { ...before }
    delete missingWorkspaces.workspaces
    for (const [label, invalidPackage] of [
      ['sem workspaces', missingWorkspaces],
      [
        'sem Geral',
        { ...before, workspaces: before.workspaces.filter((item) => item.id !== 'general') }
      ],
      [
        'dois padrões',
        {
          ...before,
          workspaces: before.workspaces.map((item) =>
            item.id === work.id ? { ...item, isDefault: true } : item
          )
        }
      ],
      [
        'Geral renomeado',
        {
          ...before,
          workspaces: before.workspaces.map((item) =>
            item.id === 'general' ? { ...item, name: 'Outro' } : item
          )
        }
      ],
      [
        'nome duplicado',
        {
          ...before,
          workspaces: before.workspaces.map((item) =>
            item.id === school.id ? { ...item, name: 'trabalho' } : item
          )
        }
      ],
      [
        'tarefa com workspace inexistente',
        {
          ...before,
          tasks: before.tasks.map((item, index) =>
            index === 0 ? { ...item, workspaceId: randomUUID() } : item
          )
        }
      ],
      [
        'rotina com workspace inexistente',
        {
          ...before,
          routines: before.routines.map((item, index) =>
            index === 0 ? { ...item, workspaceId: randomUUID() } : item
          )
        }
      ],
      [
        'subtarefa em outro workspace',
        {
          ...before,
          tasks: before.tasks.map((item) =>
            item.id === child.id ? { ...item, workspaceId: work.id } : item
          )
        }
      ]
    ]) {
      const rejected = await call(api, '/profile/import', 'POST', invalidPackage, target.id, 400)
      assert.equal(rejected.code, 'VALIDATION_ERROR', label)
    }

    const after = await call(api, '/profile/export', 'GET', undefined, target.id)
    for (const key of [
      'workspaces',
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

    const invalidActivePackage = {
      ...before,
      settings: { ...before.settings, 'workspaces.activeId': randomUUID() }
    }
    await call(api, '/profile/import', 'POST', invalidActivePackage, target.id)
    const normalizedActive = await call(api, '/profile/export', 'GET', undefined, target.id)
    assert.equal(normalizedActive.settings['workspaces.activeId'], 'general')

    const v1 = {
      ...before,
      formatVersion: 1,
      settings: { ...before.settings, 'workspaces.activeId': school.id },
      tasks: before.tasks.map(({ workspaceId, ...task }) => task),
      routines: before.routines.map(({ workspaceId, ...routine }) => routine)
    }
    delete v1.workspaces
    delete v1.taskBoards
    const invalidV1 = await call(
      api,
      '/profile/import',
      'POST',
      { ...v1, workspaces: before.workspaces },
      target.id,
      400
    )
    assert.equal(invalidV1.code, 'VALIDATION_ERROR')
    const v1Summary = await call(api, '/profile/import', 'POST', v1, target.id)
    assert.equal(v1Summary.workspaces, 1)
    assert.equal(v1Summary.tasks, 5)
    assert.equal(v1Summary.routines, 2)
    const migratedV1 = await call(api, '/profile/export', 'GET', undefined, target.id)
    assert.equal(migratedV1.formatVersion, 3)
    assert.equal(migratedV1.workspaces.length, 1)
    assert.equal(migratedV1.workspaces[0].id, 'general')
    assert.ok(migratedV1.tasks.every((item) => item.workspaceId === 'general'))
    assert.ok(migratedV1.routines.every((item) => item.workspaceId === 'general'))
    assert.equal(migratedV1.settings['workspaces.activeId'], 'general')
  } finally {
    await api.close()
  }
})
