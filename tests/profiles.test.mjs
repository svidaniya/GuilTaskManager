/* eslint-disable @typescript-eslint/explicit-function-return-type -- JavaScript test runner. */
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import { after, test } from 'node:test'
import ts from 'typescript'

const require = createRequire(import.meta.url)
const directory = mkdtempSync(join(tmpdir(), 'guil-profiles-'))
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
const serialize = (data) => JSON.stringify(data)

after(() => {
  db.closeDatabase()
  assert.equal(dirname(resolve(directory)), resolve(tmpdir()))
  assert.ok(basename(directory).startsWith('guil-profiles-'))
  rmSync(directory, { recursive: true, force: true })
})

test('profiles preserve legacy data, isolate databases, pause timers and persist edits', () => {
  assert.equal(profiles.listProfiles().length, 0)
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

test('deleting profiles removes their databases and recovery copies, preserves others and supports deleting the last profile', () => {
  const [first, second] = profiles.listProfiles()
  profiles.activateProfile(second.id)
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
