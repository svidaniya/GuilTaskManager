import { load } from './helpers/load.mjs'
/* eslint-disable @typescript-eslint/explicit-function-return-type -- JavaScript test runner. */
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'

const directory = mkdtempSync(join(tmpdir(), 'guil-auto-backup-'))
const { readApiConfig } = load('src/config/api.ts')
const { startServer } = load('src/server.ts')
const { DEFAULT_PREFERENCES, DEFAULT_AUTO_BACKUP } = load('src/shared/preferences.ts')
process.env.GUIL_API_PORT = '0'
const config = readApiConfig({ userDataPath: directory })

after(() => rmSync(directory, { recursive: true, force: true }))

async function call(api, path, method = 'GET', body, profileId) {
  const response = await fetch(`${api.baseUrl}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(profileId ? { 'X-Profile-Id': profileId } : {})
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  })
  const result = await response.json()
  assert.ok(response.ok, `${method} ${path}: ${JSON.stringify(result)}`)
  return result.data
}

function files(folder) {
  try {
    return readdirSync(folder).filter((name) => name.endsWith('.json'))
  } catch {
    return []
  }
}

test('automatic backups follow the mode, folder and delay; manual backup stays local', async () => {
  const api = await startServer(config)
  const defaultFolder = join(directory, 'backups')
  const chosenFolder = join(directory, 'escolhida')
  let profile
  const afterDelay = () => new Promise((resolve) => setTimeout(resolve, 2500))
  const save = (autoBackup) =>
    call(
      api,
      '/settings/app.preferences/value',
      'PUT',
      { value: { ...DEFAULT_PREFERENCES, autoBackup: { ...DEFAULT_AUTO_BACKUP, ...autoBackup } } },
      profile.id
    )
  const addTask = (title) => call(api, '/workspaces/general/tasks', 'POST', { title }, profile.id)
  // Status waits in the same queue as the backup triggered by the previous request.
  const status = () => call(api, '/backup/status', 'GET', undefined, profile.id)
  try {
    profile = await call(api, '/profiles', 'POST', { name: 'Backup', avatar: null })
    await call(api, `/profiles/${profile.id}/activate`, 'POST')

    await addTask('sem backup')
    await status()
    assert.equal(files(defaultFolder).length, 0)

    await save({ enabled: true, mode: 'change', delayValue: 1, delayUnit: 'seconds' })
    await afterDelay()
    assert.equal(files(defaultFolder).length, 1)
    await addTask('nova')
    await afterDelay()
    assert.equal((await status()).directory, defaultFolder)
    assert.equal(files(defaultFolder).length, 2)

    // Re-saving an unchanged routine only moves its timestamp and its place in the list.
    const routine = (id, name) =>
      call(
        api,
        '/task-routines/save',
        'POST',
        { id, name, startsAt: '2099-01-01T00:00:00.000Z', items: [] },
        profile.id
      )
    const [first, second] = [randomUUID(), randomUUID()]
    await routine(first, 'Primeira')
    await routine(second, 'Segunda')
    await afterDelay()
    const count = files(defaultFolder).length
    await routine(first, 'Primeira')
    await afterDelay()
    assert.equal(files(defaultFolder).length, count)
    await routine(first, 'Renomeada')
    await afterDelay()
    assert.equal(files(defaultFolder).length, count + 1)

    await save({ enabled: true, mode: 'change', directory: chosenFolder })
    await addTask('aguardando')
    await status()
    assert.equal(files(chosenFolder).length, 0, 'the delay postpones the backup')

    await save({ enabled: true, mode: 'interval', directory: chosenFolder })
    await status()
    assert.equal(files(chosenFolder).length, 1)
    await addTask('dentro do intervalo')
    await status()
    assert.equal(files(chosenFolder).length, 1)

    const manual = await call(api, '/backup/run', 'POST', undefined, profile.id)
    const json = JSON.parse(readFileSync(manual.path, 'utf8'))
    assert.ok(json.tasks.some((task) => task.title === 'dentro do intervalo'))
    assert.equal(Object.hasOwn(json.settings['app.preferences'], 'autoBackup'), false)

    await call(api, '/profile/import', 'POST', json, profile.id)
    const stored = await call(api, '/settings?key=app.preferences', 'GET', undefined, profile.id)
    assert.equal(stored[0].value.autoBackup.directory, chosenFolder)
    // Limit: automatic and manual backups count together; the oldest files go first.
    writeFileSync(join(chosenFolder, 'meu-arquivo.json'), '{}')
    await save({ enabled: false, directory: chosenFolder, maxBackups: 2 })
    const history = () => call(api, '/backup/history', 'GET', undefined, profile.id)
    const before = await history()
    await addTask('depois do backup')
    await call(api, '/backup/run', 'POST', undefined, profile.id)
    await call(api, '/backup/run', 'POST', undefined, profile.id)
    const entries = await history()
    assert.equal(entries.length, 2)
    assert.ok(entries.every((entry) => !before.some((old) => old.id === entry.id)))
    assert.ok(files(chosenFolder).includes('meu-arquivo.json'))

    await addTask('some ao restaurar')
    const route = `/backup/history/${entries[0].id}`
    const diff = await call(api, `${route}/diff`, 'GET', undefined, profile.id)
    assert.equal(diff.totals.removed, 1)
    await call(api, `${route}/restore`, 'POST', undefined, profile.id)
    const restored = await call(api, `${route}/diff`, 'GET', undefined, profile.id)
    assert.equal(restored.hasChanges, false)

    const remaining = await history()
    await call(api, `/backup/history/${remaining[0].id}`, 'DELETE', undefined, profile.id)
    assert.equal((await history()).length, remaining.length - 1)
    await call(api, '/backup/history', 'DELETE', undefined, profile.id)
    assert.equal((await history()).length, 0)
    assert.deepEqual(files(chosenFolder), ['meu-arquivo.json'])
  } finally {
    await api.close()
  }
})
