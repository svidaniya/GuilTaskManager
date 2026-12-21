/* eslint-disable @typescript-eslint/explicit-function-return-type -- HTTP and migration flow tests. */
import assert from 'node:assert/strict'
import Database from 'better-sqlite3'
import { randomUUID } from 'node:crypto'
import { cpSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { test } from 'node:test'
import { load } from './helpers/load.mjs'

function migrationConfig(base, databasePath, migrationsPath) {
  const databaseUrl = `file:${databasePath.replaceAll('\\', '/')}`
  return {
    ...base,
    databasePath,
    databaseUrl,
    migrationEnvironment: {
      ...base.migrationEnvironment,
      GUIL_PRISMA_DATABASE_URL: databaseUrl,
      GUIL_PRISMA_MIGRATIONS_PATH: migrationsPath
    }
  }
}

test('workspace migration preserves legacy tasks, routines and related data in Geral', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'guil-workspaces-migration-'))
  const base = load('src/config/api.ts').readApiConfig({ userDataPath: directory })
  const { deployMigrations } = load('src/models/migrations.ts')
  const databasePath = join(directory, 'legacy.sqlite')
  const legacyMigrations = join(directory, 'legacy-migrations')
  const initialMigration = '20261125000000_initial'
  try {
    cpSync(
      resolve('src/prisma/migrations/migration_lock.toml'),
      join(legacyMigrations, 'migration_lock.toml')
    )
    cpSync(
      resolve('src/prisma/migrations', initialMigration),
      join(legacyMigrations, initialMigration),
      { recursive: true }
    )
    await deployMigrations(migrationConfig(base, databasePath, legacyMigrations))

    const now = new Date().toISOString()
    const parentId = randomUUID()
    const childId = randomUUID()
    const tagId = randomUUID()
    const templateId = randomUUID()
    const routineId = randomUUID()
    const itemId = randomUUID()
    const legacy = new Database(databasePath)
    legacy.pragma('foreign_keys = ON')
    legacy
      .prepare(
        'INSERT INTO "TaskStatus" ("name", "color", "position", "isInitial", "isCompleted", "isCancelled") VALUES (?, ?, ?, ?, ?, ?)'
      )
      .run('Pendente', '#8d909b', 0, 1, 0, 0)
    const insertTask = legacy.prepare(
      'INSERT INTO "Task" ("id", "title", "statusName", "position", "createdAt", "updatedAt", "description", "priority", "completeWhenSubtasksComplete", "parentTaskId") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    )
    insertTask.run(
      parentId,
      'Legacy parent',
      'Pendente',
      0,
      now,
      now,
      'Description',
      'Alta',
      1,
      null
    )
    insertTask.run(childId, 'Legacy child', 'Pendente', 0, now, now, '', null, 0, parentId)
    legacy
      .prepare('INSERT INTO "Tag" ("id", "name", "color") VALUES (?, ?, ?)')
      .run(tagId, 'Legacy tag', '#123456')
    legacy.prepare('INSERT INTO "TaskTag" ("taskId", "tagId") VALUES (?, ?)').run(parentId, tagId)
    legacy
      .prepare(
        'INSERT INTO "TimeEntry" ("id", "taskId", "startedAt", "endedAt") VALUES (?, ?, ?, ?)'
      )
      .run(randomUUID(), parentId, '2026-01-01T10:00:00.000Z', '2026-01-01T11:00:00.000Z')
    legacy
      .prepare('INSERT INTO "TimeAdjustment" ("id", "taskId", "seconds") VALUES (?, ?, ?)')
      .run(randomUUID(), childId, 300)
    legacy
      .prepare(
        'INSERT INTO "TaskTemplate" ("id", "name", "title", "tagIds", "subtasks", "updatedAt") VALUES (?, ?, ?, ?, ?, ?)'
      )
      .run(templateId, 'Legacy template', 'Template title', '[]', '[]', now)
    legacy
      .prepare(
        'INSERT INTO "TaskRoutine" ("id", "name", "startsAt", "status", "items", "pausedItemStates", "updatedAt") VALUES (?, ?, ?, ?, ?, ?, ?)'
      )
      .run(routineId, 'Legacy routine', now, 'paused', '[]', '{}', now)
    legacy
      .prepare(
        'INSERT INTO "RoutineExecution" ("itemId", "occurrenceAt", "taskId", "completedAt") VALUES (?, ?, ?, ?)'
      )
      .run(itemId, now, childId, now)
    legacy.close()

    await deployMigrations(
      migrationConfig(base, databasePath, base.migrationEnvironment.GUIL_PRISMA_MIGRATIONS_PATH)
    )
    // Deploying again must be a no-op and must not duplicate Geral.
    await deployMigrations(
      migrationConfig(base, databasePath, base.migrationEnvironment.GUIL_PRISMA_MIGRATIONS_PATH)
    )

    const migrated = new Database(databasePath)
    try {
      const workspaces = migrated.prepare('SELECT * FROM "Workspace"').all()
      assert.equal(workspaces.length, 1)
      assert.deepEqual(
        {
          id: workspaces[0].id,
          name: workspaces[0].name,
          icon: workspaces[0].icon,
          description: workspaces[0].description,
          isDefault: workspaces[0].isDefault
        },
        {
          id: 'general',
          name: 'Geral',
          icon: 'LayoutGrid',
          description: 'Tarefas sem um contexto específico.',
          isDefault: 1
        }
      )
      const tasks = migrated.prepare('SELECT "id", "workspaceId", "parentTaskId" FROM "Task"').all()
      assert.equal(tasks.length, 2)
      assert.ok(tasks.every((task) => task.workspaceId === 'general'))
      assert.equal(tasks.find((task) => task.id === childId).parentTaskId, parentId)
      const routines = migrated.prepare('SELECT "id", "workspaceId" FROM "TaskRoutine"').all()
      assert.equal(routines.length, 1)
      assert.equal(routines[0].workspaceId, 'general')
      for (const [table, count] of [
        ['TaskStatus', 1],
        ['Tag', 1],
        ['TaskTag', 1],
        ['TimeEntry', 1],
        ['TimeAdjustment', 1],
        ['TaskTemplate', 1],
        ['TaskRoutine', 1],
        ['RoutineExecution', 1]
      ])
        assert.equal(
          migrated.prepare(`SELECT COUNT(*) AS count FROM "${table}"`).get().count,
          count
        )

      const taskForeignKeys = migrated.pragma('foreign_key_list("Task")')
      assert.ok(
        taskForeignKeys.some(
          (key) =>
            key.table === 'Workspace' && key.from === 'workspaceId' && key.on_delete === 'CASCADE'
        )
      )
      const routineForeignKeys = migrated.pragma('foreign_key_list("TaskRoutine")')
      assert.ok(
        routineForeignKeys.some(
          (key) =>
            key.table === 'Workspace' && key.from === 'workspaceId' && key.on_delete === 'RESTRICT'
        )
      )
      assert.deepEqual(migrated.pragma('foreign_key_check'), [])
    } finally {
      migrated.close()
    }
  } finally {
    assert.equal(dirname(resolve(directory)), resolve(tmpdir()))
    assert.ok(basename(directory).startsWith('guil-workspaces-migration-'))
    rmSync(directory, { recursive: true, force: true })
  }
})

test('workspace API enforces Geral, uniqueness, active selection, routine lock and deletion', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'guil-workspaces-api-'))
  const config = load('src/config/api.ts').readApiConfig({ userDataPath: directory })
  const api = await load('src/server.ts').startServer({ ...config, port: 0 })
  const { getPrismaClient } = load('src/prisma/client.ts')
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
    const profile = await request('/profiles', 'POST', { name: 'Workspaces', avatar: null }, 201)
    profileId = profile.id
    await request(`/profiles/${profileId}/activate`, 'POST')

    const initial = await request('/workspaces')
    assert.equal(initial.activeWorkspaceId, 'general')
    assert.equal(initial.workspaces.length, 1)
    assert.deepEqual(
      {
        id: initial.workspaces[0].id,
        name: initial.workspaces[0].name,
        icon: initial.workspaces[0].icon,
        description: initial.workspaces[0].description,
        isDefault: initial.workspaces[0].isDefault,
        taskCount: initial.workspaces[0].taskCount,
        routineCount: initial.workspaces[0].routineCount
      },
      {
        id: 'general',
        name: 'Geral',
        icon: 'LayoutGrid',
        description: 'Tarefas sem um contexto específico.',
        isDefault: true,
        taskCount: 0,
        routineCount: 0
      }
    )
    assert.equal(typeof initial.workspaces[0].createdAt, 'string')
    assert.equal(typeof initial.workspaces[0].updatedAt, 'string')

    await request('/workspaces', 'POST', { name: '', icon: 'Briefcase' }, 400)
    await request('/workspaces', 'POST', { name: 'Trabalho', icon: 'UnknownIcon' }, 400)
    await request('/workspaces', 'POST', { name: 'Trabalho' }, 400)
    await request(
      '/workspaces',
      'POST',
      { name: 'Trabalho', icon: 'Briefcase', description: 'x'.repeat(501) },
      400
    )
    await request('/workspaces', 'POST', { name: 'x'.repeat(81), icon: 'Briefcase' }, 400)
    await request('/workspaces', 'POST', { name: 'Geral', icon: 'Briefcase' }, 409)

    const work = await request(
      '/workspaces',
      'POST',
      { name: '  Trabalho  ', icon: 'Briefcase', description: '  Projetos e reuniões  ' },
      201
    )
    assert.equal(work.name, 'Trabalho')
    assert.equal(work.icon, 'Briefcase')
    assert.equal(work.description, 'Projetos e reuniões')
    assert.equal(work.isDefault, false)
    assert.equal(work.taskCount, 0)
    assert.equal(work.routineCount, 0)
    await request('/workspaces', 'POST', { name: 'trabalho', icon: 'Home' }, 409)

    const edited = await request(`/workspaces/${work.id}`, 'PUT', {
      name: 'Trabalho remoto',
      icon: 'Code2',
      description: 'Contexto profissional'
    })
    assert.equal(edited.id, work.id)
    assert.equal(edited.name, 'Trabalho remoto')
    assert.equal(edited.icon, 'Code2')
    assert.equal(edited.description, 'Contexto profissional')
    await request(`/workspaces/${work.id}`, 'PUT', { name: 'GERAL' }, 409)
    await request('/workspaces/general', 'PUT', { name: 'Outro' }, 409)
    await request('/workspaces/general', 'DELETE', undefined, 409)

    await request('/workspaces/active', 'PUT', { workspaceId: randomUUID() }, 404)
    await request('/workspaces/active', 'PUT', { workspaceId: work.id })
    let listed = await request('/workspaces')
    assert.equal(listed.activeWorkspaceId, work.id)
    assert.equal(listed.workspaces.find((item) => item.id === work.id).name, 'Trabalho remoto')

    // A persisted invalid id must fall back to Geral and be corrected.
    await request('/settings/workspaces.activeId', 'PUT', { value: 'missing-workspace' })
    listed = await request('/workspaces')
    assert.equal(listed.activeWorkspaceId, 'general')
    assert.equal((await request('/settings/workspaces.activeId')).value, 'general')
    await request('/workspaces/active', 'PUT', { workspaceId: work.id })

    // Task collections are explicit about their workspace; the old global collection is gone.
    const generalTask = await request(
      '/workspaces/general/tasks',
      'POST',
      { title: 'Tarefa geral' },
      201
    )
    assert.equal(generalTask.workspaceId, 'general')
    const generalWithChild = await request(
      '/workspaces/general/tasks',
      'POST',
      { title: 'Subtarefa geral', parentTaskId: generalTask.id },
      201
    )
    assert.equal(generalWithChild.subtasks[0].workspaceId, 'general')
    const workspaceTask = await request(
      '/workspaces/general/tasks',
      'POST',
      { title: 'Outra tarefa geral' },
      201
    )
    assert.equal(workspaceTask.workspaceId, 'general')
    await request('/tasks', 'GET', undefined, 404)
    await request('/tasks', 'POST', { title: 'Sem workspace' }, 404)
    await request('/workspace/tasks', 'GET', undefined, 404)
    await request('/workspace/tasks', 'POST', { title: 'Sem workspace' }, 404)

    const routine = await request(
      '/task-routines',
      'POST',
      { name: 'Rotina compartilhada', startsAt: new Date().toISOString(), items: [] },
      201
    )
    assert.equal(routine.workspaceId, 'general')
    listed = await request('/workspaces')
    assert.equal(listed.workspaces.find((item) => item.id === 'general').taskCount, 3)
    assert.equal(listed.workspaces.find((item) => item.id === 'general').routineCount, 1)

    // The routine API points the routine to a custom workspace and locks it.
    const redirected = await request(`/task-routines/${routine.id}`, 'PUT', {
      workspaceId: work.id
    })
    assert.equal(redirected.workspaceId, work.id)
    listed = await request('/workspaces')
    assert.equal(listed.workspaces.find((item) => item.id === work.id).routineCount, 1)
    const editBlocked = await request(`/workspaces/${work.id}`, 'PUT', { name: 'Bloqueado' }, 409)
    assert.match(editBlocked.message, /rotina/)
    const deleteBlocked = await request(`/workspaces/${work.id}`, 'DELETE', undefined, 409)
    assert.match(deleteBlocked.message, /rotina/)
    assert.ok((await request('/workspaces')).workspaces.some((item) => item.id === work.id))

    const released = await request(`/task-routines/${routine.id}`, 'PUT', {
      workspaceId: 'general'
    })
    assert.equal(released.workspaceId, 'general')
    await request(`/workspaces/${work.id}`, 'PUT', { description: 'Liberado' })
    await request(`/workspaces/${work.id}`, 'DELETE')
    listed = await request('/workspaces')
    assert.equal(listed.activeWorkspaceId, 'general')
    assert.ok(!listed.workspaces.some((item) => item.id === work.id))

    // Deleting a non-active workspace keeps the current selection.
    const first = await request(
      '/workspaces',
      'POST',
      { name: 'Escola', icon: 'GraduationCap' },
      201
    )
    const second = await request('/workspaces', 'POST', { name: 'Dia a dia', icon: 'Home' }, 201)
    await request('/workspaces/active', 'PUT', { workspaceId: first.id })
    await request(`/workspaces/${second.id}`, 'DELETE')
    assert.equal((await request('/workspaces')).activeWorkspaceId, first.id)

    // Cascade: tasks, subtasks, tag links, time data and routine execution references.
    const tag = await request('/tags', 'POST', { name: 'Escola tag', color: '#123456' }, 201)
    const prisma = getPrismaClient()
    const root = await prisma.task.create({
      data: { title: 'Prova', statusName: 'Pendente', workspaceId: first.id }
    })
    const schoolChild = await prisma.task.create({
      data: {
        title: 'Revisar matéria',
        statusName: 'Pendente',
        workspaceId: first.id,
        parentTaskId: root.id
      }
    })
    await prisma.taskTag.create({ data: { taskId: root.id, tagId: tag.id } })
    await prisma.timeEntry.create({
      data: {
        taskId: root.id,
        startedAt: new Date('2026-01-01T10:00:00.000Z'),
        endedAt: new Date('2026-01-01T11:00:00.000Z')
      }
    })
    await prisma.timeAdjustment.create({ data: { taskId: schoolChild.id, seconds: 120 } })
    const executionItemId = randomUUID()
    await prisma.routineExecution.create({
      data: {
        itemId: executionItemId,
        occurrenceAt: new Date(),
        taskId: root.id,
        completedAt: new Date()
      }
    })
    listed = await request('/workspaces')
    assert.equal(listed.workspaces.find((item) => item.id === first.id).taskCount, 2)

    const deleted = await request(`/workspaces/${first.id}`, 'DELETE')
    assert.equal(deleted.deletedTaskCount, 2)
    listed = await request('/workspaces')
    assert.equal(listed.activeWorkspaceId, 'general')
    assert.ok(!listed.workspaces.some((item) => item.id === first.id))
    assert.equal(await prisma.task.count({ where: { workspaceId: first.id } }), 0)
    assert.equal(await prisma.task.count({ where: { id: { in: [root.id, schoolChild.id] } } }), 0)
    assert.equal(await prisma.taskTag.count({ where: { taskId: root.id } }), 0)
    assert.equal(await prisma.timeEntry.count({ where: { taskId: root.id } }), 0)
    assert.equal(await prisma.timeAdjustment.count({ where: { taskId: schoolChild.id } }), 0)
    assert.equal(
      await prisma.routineExecution.count({ where: { taskId: null, itemId: executionItemId } }),
      1
    )
    assert.ok(await prisma.tag.findUnique({ where: { id: tag.id } }))
    assert.ok(await prisma.task.findUnique({ where: { id: generalTask.id } }))
    assert.ok((await request('/workspaces')).workspaces.some((item) => item.id === 'general'))

    // The general workspace counts include subtasks.
    const general = (await request('/workspaces')).workspaces.find((item) => item.id === 'general')
    assert.equal(general.taskCount, 3)
  } finally {
    await api.close()
    assert.equal(dirname(resolve(directory)), resolve(tmpdir()))
    assert.ok(basename(directory).startsWith('guil-workspaces-api-'))
    rmSync(directory, { recursive: true, force: true })
  }
})
