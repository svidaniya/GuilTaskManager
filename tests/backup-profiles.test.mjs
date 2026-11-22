/* eslint-disable @typescript-eslint/explicit-function-return-type -- JavaScript test runner. */
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import { createHash } from 'node:crypto'
import { after, test } from 'node:test'
import ts from 'typescript'

const require = createRequire(import.meta.url)
const directory = mkdtempSync(join(tmpdir(), 'guil-backup-'))
const modules = new Map()
function load(entry) {
  const filename = resolve(entry)
  if (modules.has(filename)) return modules.get(filename)
  const code = ts.transpileModule(readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  }).outputText
  const module = { exports: {} }
  runInNewContext(code, {
    module,
    exports: module.exports,
    Buffer,
    require: (name) =>
      name === 'electron'
        ? { app: { getPath: () => directory } }
        : name.startsWith('.')
          ? load(resolve(dirname(filename), `${name}.ts`))
          : require(name)
  })
  modules.set(filename, module.exports)
  return module.exports
}
const db = load('src/main/database.ts')
const profiles = load('src/main/profiles.ts')
const backup = load('src/main/backup.ts')
const prefs = load('src/shared/preferences.ts')
const serialize = (data) => JSON.stringify(data)
const sign = (value) => {
  value.checksum = createHash('sha256').update(serialize(value.data)).digest('hex')
  return serialize(value)
}

after(() => {
  db.closeDatabase()
  assert.equal(dirname(resolve(directory)), resolve(tmpdir()))
  assert.ok(basename(directory).startsWith('guil-backup-'))
  rmSync(directory, { recursive: true, force: true })
})

test('profiles preserve legacy data, isolate databases, pause timers and persist edits', () => {
  assert.equal(profiles.listProfiles().length, 0)
  assert.throws(() => backup.exportBackup(), /perfil/)
  const task = db.createTask({ title: 'Existing task' })
  const first = profiles.saveProfile({ name: 'First', avatar: null })
  assert.equal(first.legacy, true)
  profiles.activateProfile(first.id)
  assert.equal(db.listTasks()[0].id, task.id)
  db.startTaskTimer(task.id)
  profiles.leaveProfile()
  const second = profiles.saveProfile({ name: 'Second', avatar: null })
  profiles.activateProfile(second.id)
  assert.equal(db.listTasks().length, 0)
  db.createTask({ title: 'Private task' })
  profiles.activateProfile(first.id)
  assert.equal(db.listTasks().length, 1)
  assert.equal(db.getTimeTrackerState().active, null)
  profiles.saveProfile({ name: 'Renamed', avatar: null }, second.id)
  assert.equal(profiles.listProfiles().find((p) => p.id === second.id).name, 'Renamed')
  assert.throws(() => profiles.saveProfile({ name: ' ', avatar: null }))
  assert.throws(() => profiles.activateProfile('../outside'))
})

test('backup restores all entities, preferences and history, with recovery and no duplicates', () => {
  const task = db.listTasks()[0]
  const child = db.createTask({ title: 'Child', parentTaskId: task.id })
  const tag = db.saveTag({ name: 'Study', color: '#8b7cf6' })[0]
  db.updateTask(child.id, { title: child.title, tagIds: [tag.id] })
  db.saveTaskStatus({ name: 'Review', color: '#8b7cf6' })
  db.createTimeSession(task.id, {
    startedAt: '2026-01-01T10:00:00.000Z',
    endedAt: '2026-01-01T11:00:00.000Z'
  })
  db.saveTaskTemplate({
    name: 'Backup template',
    content: {
      title: 'Template task',
      description: 'Reusable',
      estimatedSeconds: 3600,
      priority: 'Normal',
      tagIds: [tag.id],
      subtasks: [{ title: 'Template child' }]
    }
  })
  const backupRoutine = db.saveTaskRoutine({
    id: '11111111-1111-4111-8111-111111111111',
    name: 'Backup routine',
    description: 'Routine backup data',
    startsAt: '2026-01-01T10:00:00.000Z',
    endsAt: null,
    runImmediately: false,
    status: 'active',
    items: [
      {
        id: '22222222-2222-4222-8222-222222222222',
        content: {
          title: 'Routine generated task',
          description: '',
          estimatedSeconds: null,
          priority: null,
          tagIds: [],
          startScheduleMode: null,
          startDayOffset: null,
          startFixedTime: null,
          startElapsedMinutes: null,
          dueScheduleMode: null,
          dueDayOffset: null,
          dueFixedTime: null,
          dueElapsedMinutes: null,
          subtasks: []
        },
        frequency: 'once',
        interval: 1,
        unit: 'minutes',
        dailyTime: '09:00',
        taskStartTime: '09:00',
        taskDueTime: '10:00',
        status: 'active',
        nextRunAt: null,
        addedAt: '2026-01-01T10:00:00.000Z'
      }
    ]
  })
  db.processTaskRoutineOccurrences(new Date('2026-01-01T10:00:00.000Z'))
  assert.equal(db.listTaskRoutines()[0].id, backupRoutine.id)
  db.writeSetting(prefs.PREFERENCES_KEY, prefs.DEFAULT_PREFERENCES)
  const content = backup.exportBackup()
  const expected = JSON.parse(content).data
  db.createTask({ title: 'Created after backup' })
  const preview = backup.inspectBackup(content)
  assert.equal(preview.templates, 1)
  const recovery = backup.restoreBackup(preview.token)
  assert.equal(
    JSON.parse(readFileSync(recovery, 'utf8')).data.tasks.length,
    expected.tasks.length + 1
  )
  assert.equal(serialize(JSON.parse(backup.exportBackup()).data), serialize(expected))
  backup.restoreBackup(backup.inspectBackup(content).token)
  assert.equal(
    db.listTasks().length,
    expected.tasks.filter((row) => row.parent_task_id === null).length
  )
  assert.equal(db.listTimeSessions(task.id).length, expected.time_entries.length)
  assert.equal(
    db.listTaskRoutines().find((item) => item.id === backupRoutine.id).name,
    'Backup routine'
  )
  assert.equal(
    db.getDatabase().prepare('SELECT COUNT(*) AS count FROM routine_executions').get().count,
    1
  )
  assert.throws(() => backup.restoreBackup(preview.token))
})

test('legacy backups without templates remain restorable', () => {
  const value = JSON.parse(backup.exportBackup())
  delete value.data.task_templates
  const legacyContent = sign(value)
  const preview = backup.inspectBackup(legacyContent)
  assert.equal(preview.templates, 0)
  backup.restoreBackup(preview.token)
  assert.equal(db.listTaskTemplates().length, 0)
})

test('invalid, tampered, duplicate and orphaned backups are rejected without changing data', () => {
  const before = JSON.parse(backup.exportBackup()).data
  const content = backup.exportBackup()
  assert.throws(() => backup.inspectBackup('{'))
  for (const mutate of [
    (v) => {
      v.version = 99
    },
    (v) => {
      v.data.tasks[0].status = 'Missing'
    },
    (v) => {
      v.data.tasks.push(v.data.tasks[0])
    },
    (v) => {
      v.data.tasks[0].title = 123
    },
    (v) => {
      v.data.time_entries[0].task_id = 'missing'
    },
    (v) => {
      v.data.tasks[0].created_at = 'bad date'
    },
    (v) => {
      v.data.tasks[0].extra = true
    },
    (v) => {
      v.data.app_settings[0].value = '{}'
    }
  ]) {
    const value = JSON.parse(content)
    mutate(value)
    assert.throws(() => backup.inspectBackup(sign(value)))
    assert.equal(serialize(JSON.parse(backup.exportBackup()).data), serialize(before))
  }
  const value = JSON.parse(content)
  value.data.tasks[0].title = 'Tampered'
  assert.throws(() => backup.inspectBackup(serialize(value)))
  const preview = backup.inspectBackup(content)
  const other = profiles.listProfiles()[1]
  profiles.activateProfile(other.id)
  assert.throws(() => backup.restoreBackup(preview.token), /novamente/)
})

test('deleting profiles removes their databases and recovery copies, preserves others and supports deleting the last profile', () => {
  const [first, second] = profiles.listProfiles()
  const avatar = `data:image/png;base64,${readFileSync('src/renderer/src/assets/imagens/violeta.png').toString('base64')}`
  profiles.saveProfile({ name: second.name, avatar }, second.id)
  assert.equal(profiles.listProfiles().find((p) => p.id === second.id).avatar, avatar)
  const externalBackup = join(directory, 'external-backup.json')
  writeFileSync(externalBackup, 'preserved')
  const remainingTasks = serialize(db.listTasks())
  assert.throws(() => profiles.deleteProfile('../outside'))
  profiles.deleteProfile(first.id)
  assert.equal(existsSync(join(directory, 'data', 'guil.sqlite')), false)
  assert.equal(existsSync(join(directory, 'data', 'recovery', first.id)), false)
  assert.equal(profiles.listProfiles().length, 1)
  assert.equal(serialize(db.listTasks()), remainingTasks)
  assert.equal(readFileSync(externalBackup, 'utf8'), 'preserved')
  profiles.deleteProfile(second.id)
  assert.equal(existsSync(join(directory, 'data', `profile-${second.id}.sqlite`)), false)
  assert.equal(profiles.listProfiles().length, 0)
  assert.throws(() => profiles.requireProfile())
  const fresh = profiles.saveProfile({ name: 'Fresh start', avatar: null })
  assert.equal(fresh.legacy, false)
  profiles.activateProfile(fresh.id)
  assert.equal(db.listTasks().length, 0)
})
