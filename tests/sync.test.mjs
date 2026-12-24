import { load } from './helpers/load.mjs'
/* eslint-disable @typescript-eslint/explicit-function-return-type -- JavaScript test runner. */
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'

const directory = mkdtempSync(join(tmpdir(), 'guil-sync-'))
const { readApiConfig } = load('src/config/api.ts')
const { startServer } = load('src/server.ts')
const { DEFAULT_PREFERENCES } = load('src/shared/preferences.ts')
const { isSyncOutOfDate } = load('src/shared/sync.ts')
const { diffProfileJson } = load('src/services/syncDiff.ts')
const tokenStore = load('src/services/syncToken.service.ts')
const cryptoService = load('src/services/crypto.service.ts')

process.env.GUIL_API_PORT = '0'
process.env.GUIL_API_USER_DATA_PATH = directory
const config = readApiConfig({ userDataPath: directory })

const tokens = new Map()
let requestLog = []
let tokenCreations = 0
let storageAvailable = true

tokenStore.setSafeStorage({
  isAvailable: () => storageAvailable,
  encrypt: (text) => Buffer.from(Buffer.from(text, 'utf8').toString('base64'), 'utf8'),
  decrypt: (buffer) => Buffer.from(buffer.toString('utf8'), 'base64').toString('utf8')
})

async function readBody(request) {
  const chunks = []
  for await (const chunk of request) chunks.push(chunk)
  return Buffer.concat(chunks).toString('utf8')
}

const external = createServer((request, response) => {
  void (async () => {
    requestLog.push(`${request.method} ${request.url}`)
    const send = (status, body) => {
      response.writeHead(status, { 'Content-Type': 'application/json' })
      response.end(JSON.stringify(body))
    }
    const header = request.headers.authorization
    const bearer = header?.startsWith('Bearer ') ? header.slice('Bearer '.length) : null

    if (request.url === '/health') return send(200, { status: 'ok' })
    if (request.url === '/help') return send(200, { detail: 'fake rules' })
    if (request.url === '/about') return send(200, { name: 'fake', auto_refresh: 7, auto_commit: 45 })
    if (request.url === '/tokens' && request.method === 'POST') {
      tokenCreations += 1
      const token = randomBytes(48).toString('base64url')
      tokens.set(token, { data: null, updatedAt: null })
      return send(201, { token })
    }
    if (request.url === '/tokens' && request.method === 'DELETE') {
      if (!bearer || !tokens.has(bearer)) return send(401, { detail: 'invalid' })
      tokens.delete(bearer)
      response.writeHead(204).end()
      return
    }
    if (!bearer || !tokens.has(bearer)) return send(401, { detail: 'invalid' })
    const entry = tokens.get(bearer)
    if (request.url === '/last_commit') return send(200, { last_commit: entry.updatedAt })
    if (request.url === '/data' && request.method === 'POST') {
      const payload = JSON.parse(await readBody(request))
      entry.data = payload.data
      entry.updatedAt = new Date().toISOString()
      return send(200, { updated_at: entry.updatedAt })
    }
    if (request.url === '/data' && request.method === 'GET')
      return send(200, { data: entry.data, updated_at: entry.updatedAt })
    send(404, { detail: 'not found' })
  })().catch((error) => {
    response.writeHead(500).end(String(error))
  })
})

await new Promise((resolve) => external.listen(0, '127.0.0.1', resolve))
const externalUrl = `http://127.0.0.1:${external.address().port}`

after(async () => {
  tokenStore.setSafeStorage(undefined)
  if (external.listening) await new Promise((resolve) => external.close(resolve))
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
  const text = await response.text()
  const result = text ? JSON.parse(text) : null
  assert.equal(response.status, expected, `${method} ${path}: ${text}`)
  return expected >= 400 ? result.error : result?.data
}

test('sync token, commit and pull work end-to-end with an external API', async () => {
  const api = await startServer(config)
  try {
    const source = await call(api, '/profiles', 'POST', { name: 'Sync A', avatar: null }, null, 201)
    await call(api, `/profiles/${source.id}/activate`, 'POST')
    const preferences = { ...DEFAULT_PREFERENCES, syncApiUrl: externalUrl }
    await call(
      api,
      `/settings/${encodeURIComponent('app.preferences')}/value`,
      'PUT',
      { value: preferences },
      source.id
    )
    await call(
      api,
      '/workspaces/general/tasks',
      'POST',
      { title: 'Tarefa sincronizada' },
      source.id,
      201
    )
    await call(
      api,
      '/settings',
      'POST',
      { key: 'sync.custom', value: { ok: true } },
      source.id,
      201
    )

    const before = await call(api, '/sync/status', 'GET', undefined, source.id)
    assert.equal(before.hasToken, false)
    assert.equal(before.online, true)
    assert.equal(before.help, 'fake rules')
    assert.equal(before.refreshSeconds, 7)
    assert.equal(before.autoCommitSeconds, 45)
    assert.equal(before.apiUrl, externalUrl)

    const created = await call(api, '/sync/token', 'POST', undefined, source.id, 201)
    const token = created.token
    assert.ok(token)
    assert.equal(tokens.has(token), true)
    assert.equal(tokenCreations, 1)
    const revealed = await call(api, '/sync/token', 'GET', undefined, source.id)
    assert.equal(revealed.token, token)
    const withToken = await call(api, '/sync/status', 'GET', undefined, source.id)
    assert.equal(withToken.hasToken, true)
    assert.equal(JSON.stringify(withToken).includes(token), false)

    const committed = await call(api, '/sync/commit', 'POST', undefined, source.id)
    assert.equal(committed.unchanged, false)
    assert.ok(committed.lastCommitAt)
    assert.ok(committed.serverUpdatedAt)
    const storedPackage = tokens.get(token).data
    assert.ok(storedPackage)
    assert.equal(storedPackage.includes('Tarefa sincronizada'), false)
    const parsed = JSON.parse(cryptoService.decrypt(storedPackage, token))
    assert.equal(parsed.tasks[0].title, 'Tarefa sincronizada')
    assert.equal(parsed.profile.name, 'Sync A')
    assert.equal(parsed.settings['sync.custom'].ok, true)
    assert.equal(Object.hasOwn(parsed.settings, 'sync.state'), false)
    assert.equal(Object.hasOwn(parsed.settings['app.preferences'], 'syncApiUrl'), false)
    const afterCommit = await call(api, '/sync/status', 'GET', undefined, source.id)
    assert.ok(afterCommit.lastCommitAt)
    assert.equal(afterCommit.serverLastCommitAt, committed.serverUpdatedAt)
    assert.equal(isSyncOutOfDate(afterCommit), false)

    requestLog = []
    const unchangedCommit = await call(api, '/sync/commit', 'POST', undefined, source.id)
    assert.equal(unchangedCommit.unchanged, true)
    assert.equal(unchangedCommit.lastCommitAt, committed.lastCommitAt)
    assert.equal(unchangedCommit.serverUpdatedAt, committed.serverUpdatedAt)
    assert.deepEqual(requestLog, ['GET /data'])
    assert.equal(tokens.get(token).data, storedPackage)

    // Timestamps, exportedAt and appVersion alone do not count as data changes.
    const remoteWithMetadata = JSON.parse(cryptoService.decrypt(storedPackage, token))
    remoteWithMetadata.exportedAt = '2030-01-01T00:00:00.000Z'
    remoteWithMetadata.appVersion = '9.9.9'
    remoteWithMetadata.tasks[0].createdAt = '2030-01-01T00:00:00.000Z'
    remoteWithMetadata.tasks[0].updatedAt = '2030-01-01T00:00:00.000Z'
    remoteWithMetadata.workspaces[0].updatedAt = '2030-01-01T00:00:00.000Z'
    const metadataPackage = cryptoService.encrypt(JSON.stringify(remoteWithMetadata), token)
    const metadataRemoteTime = new Date(Date.now() + 1_000).toISOString()
    tokens.get(token).data = metadataPackage
    tokens.get(token).updatedAt = metadataRemoteTime
    requestLog = []
    const metadataOnlyCommit = await call(api, '/sync/commit', 'POST', undefined, source.id)
    assert.equal(metadataOnlyCommit.unchanged, true)
    assert.equal(metadataOnlyCommit.lastCommitAt, committed.lastCommitAt)
    assert.equal(metadataOnlyCommit.serverUpdatedAt, metadataRemoteTime)
    assert.deepEqual(requestLog, ['GET /data'])
    assert.equal(tokens.get(token).data, metadataPackage)
    const afterSkippedCommit = await call(api, '/sync/status', 'GET', undefined, source.id)
    assert.equal(afterSkippedCommit.lastCommitAt, committed.lastCommitAt)
    assert.equal(afterSkippedCommit.serverLastCommitAt, metadataRemoteTime)
    assert.equal(isSyncOutOfDate(afterSkippedCommit), false)

    const target = await call(api, '/profiles', 'POST', { name: 'Sync B', avatar: null }, null, 201)
    await call(api, `/profiles/${target.id}/activate`, 'POST')
    await call(
      api,
      `/settings/${encodeURIComponent('app.preferences')}/value`,
      'PUT',
      { value: preferences },
      target.id
    )
    const attached = await call(api, '/sync/token', 'PUT', { token }, target.id)
    assert.equal(attached.ok, true)
    await call(api, '/workspaces/general/tasks', 'POST', { title: 'Tarefa local' }, target.id, 201)
    const beforeFirstPull = await call(api, '/sync/status', 'GET', undefined, target.id)
    assert.equal(isSyncOutOfDate(beforeFirstPull), true)

    const preview = await call(api, '/sync/pull/preview', 'POST', undefined, target.id)
    assert.equal(preview.hasRemoteData, true)
    assert.equal(preview.profileName, 'Sync A')
    assert.equal(preview.hasChanges, true)
    assert.equal(preview.totals.added, 2)
    assert.equal(preview.totals.removed, 1)
    assert.equal(preview.totals.updated, 0)
    const previewWorkspaces = preview.groups.find((group) => group.key === 'workspaces')
    assert.equal(previewWorkspaces.label, 'Workspaces')
    assert.equal(previewWorkspaces.unchanged, 1)
    assert.deepEqual(previewWorkspaces.added, [])
    const previewTasks = preview.groups.find((group) => group.key === 'tasks')
    assert.deepEqual(
      previewTasks.added.map((item) => item.label),
      ['Tarefa sincronizada']
    )
    assert.deepEqual(
      previewTasks.removed.map((item) => item.label),
      ['Tarefa local']
    )
    const previewSettings = preview.groups.find((group) => group.key === 'settings')
    assert.deepEqual(
      previewSettings.added.map((item) => item.label),
      ['sync.custom']
    )
    // A prévia não pode alterar dados nem o estado de sincronização.
    const stillLocal = await call(api, '/workspaces/general/tasks', 'GET', undefined, target.id)
    assert.deepEqual(
      stillLocal.map((task) => task.title),
      ['Tarefa local']
    )
    const statusAfterPreview = await call(api, '/sync/status', 'GET', undefined, target.id)
    assert.equal(statusAfterPreview.lastPullAt, null)

    const pulled = await call(api, '/sync/pull', 'POST', undefined, target.id)
    assert.equal(pulled.applied, true)
    assert.equal(pulled.profileName, 'Sync A')
    assert.equal(pulled.summary.workspaces, 1)
    assert.equal(pulled.summary.tasks, 1)
    const targetTasks = await call(api, '/workspaces/general/tasks', 'GET', undefined, target.id)
    assert.equal(targetTasks.length, 1)
    assert.equal(targetTasks[0].title, 'Tarefa sincronizada')
    const selected = await call(api, '/profiles/selected', 'GET', undefined, null)
    assert.equal(selected.name, 'Sync B')
    const afterPull = await call(api, '/sync/status', 'GET', undefined, target.id)
    assert.ok(afterPull.lastPullAt)
    assert.equal(afterPull.lastCommitAt, null)
    assert.equal(afterPull.apiUrl, externalUrl)
    assert.equal(isSyncOutOfDate(afterPull), false)

    const unchangedPreview = await call(api, '/sync/pull/preview', 'POST', undefined, target.id)
    assert.equal(unchangedPreview.hasRemoteData, true)
    assert.equal(unchangedPreview.hasChanges, false)
    assert.equal(unchangedPreview.totals.added, 0)
    assert.equal(unchangedPreview.totals.removed, 0)
    assert.equal(unchangedPreview.totals.updated, 0)

    requestLog = []
    const targetUnchangedCommit = await call(api, '/sync/commit', 'POST', undefined, target.id)
    assert.equal(targetUnchangedCommit.unchanged, true)
    assert.equal(targetUnchangedCommit.lastCommitAt, null)
    assert.equal(targetUnchangedCommit.serverUpdatedAt, metadataRemoteTime)
    assert.deepEqual(requestLog, ['GET /data'])

    const targetTaskList = await call(api, '/workspaces/general/tasks', 'GET', undefined, target.id)
    await call(
      api,
      `/workspace/tasks/${targetTaskList[0].id}`,
      'PUT',
      { title: 'Tarefa alterada localmente' },
      target.id
    )
    requestLog = []
    const changedTargetCommit = await call(api, '/sync/commit', 'POST', undefined, target.id)
    assert.equal(changedTargetCommit.unchanged, false)
    assert.ok(changedTargetCommit.lastCommitAt)
    assert.ok(changedTargetCommit.serverUpdatedAt)
    assert.deepEqual(requestLog, ['GET /data', 'POST /data'])

    const exported = await call(api, '/profile/export', 'GET', undefined, target.id)
    const changed = JSON.parse(JSON.stringify(exported))
    const changedWorkspace = {
      id: randomUUID(),
      name: 'Workspace novo',
      icon: 'Briefcase',
      description: '',
      isDefault: false,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z'
    }
    changed.workspaces.push(changedWorkspace)
    changed.tasks[0].title = 'Tarefa atualizada'
    changed.tasks[0].workspaceId = changedWorkspace.id
    changed.tags.push({ id: randomUUID(), name: 'Tag nova', color: '#123456' })
    changed.settings['app.preferences'].theme =
      exported.settings['app.preferences'].theme === 'dark' ? 'light' : 'dark'
    const diff = diffProfileJson(exported, changed)
    const changedTasks = diff.groups.find((group) => group.key === 'tasks')
    assert.deepEqual(
      changedTasks.updated.map((item) => item.label),
      ['Tarefa atualizada']
    )
    assert.ok(changedTasks.updated[0].fields.includes('title'))
    assert.ok(changedTasks.updated[0].fields.includes('workspaceId'))
    const changedWorkspaces = diff.groups.find((group) => group.key === 'workspaces')
    assert.deepEqual(
      changedWorkspaces.added.map((item) => item.label),
      ['Workspace novo']
    )
    const changedTags = diff.groups.find((group) => group.key === 'tags')
    assert.deepEqual(
      changedTags.added.map((item) => item.label),
      ['Tag nova']
    )
    const changedSettings = diff.groups.find((group) => group.key === 'settings')
    assert.ok(changedSettings.updated[0].fields.includes('theme'))

    // Novo commit remoto posterior ao último pull deve marcar o destino como desincronizado.
    const nextRemoteTimestamp = new Date(Date.now() + 5_000).toISOString()
    tokens.get(token).updatedAt = nextRemoteTimestamp
    const withRemoteCommit = await call(api, '/sync/status', 'GET', undefined, target.id)
    assert.equal(withRemoteCommit.serverLastCommitAt, nextRemoteTimestamp)
    assert.equal(isSyncOutOfDate(withRemoteCommit), true)
    tokens.get(token).updatedAt = committed.serverUpdatedAt

    tokens.get(token).data = cryptoService.encrypt(
      JSON.stringify({ formatVersion: 1 }),
      'z'.repeat(86)
    )
    const wrong = await call(api, '/sync/pull', 'POST', undefined, target.id, 400)
    assert.equal(wrong.code, 'SYNC_INVALID_PACKAGE')
    const unchanged = await call(api, '/workspaces/general/tasks', 'GET', undefined, target.id)
    assert.equal(unchanged.length, 1)

    // A corrupt remote package is skipped by comparison and overwritten by a normal commit.
    requestLog = []
    const recoveredCommit = await call(api, '/sync/commit', 'POST', undefined, target.id)
    assert.equal(recoveredCommit.unchanged, false)
    assert.deepEqual(requestLog, ['GET /data', 'POST /data'])
    const recoveredPackage = JSON.parse(cryptoService.decrypt(tokens.get(token).data, token))
    assert.equal(recoveredPackage.tasks[0].title, 'Tarefa alterada localmente')

    requestLog = []
    await call(api, '/sync/token', 'DELETE', undefined, target.id)
    assert.deepEqual(requestLog, [])
    const detached = await call(api, '/sync/status', 'GET', undefined, target.id)
    assert.equal(detached.hasToken, false)

    await call(api, '/sync/token', 'PUT', { token }, target.id)
    requestLog = []
    const deleted = await call(api, '/sync/token/remote', 'DELETE', undefined, target.id)
    assert.equal(deleted.ok, true)
    assert.equal(tokens.has(token), false)
    assert.ok(requestLog.includes('DELETE /tokens'))
    const afterDelete = await call(api, '/sync/status', 'GET', undefined, target.id)
    assert.equal(afterDelete.hasToken, false)

    const unknown = randomBytes(48).toString('base64url')
    const invalidAttach = await call(api, '/sync/token', 'PUT', { token: unknown }, target.id, 401)
    assert.equal(invalidAttach.code, 'SYNC_UNAUTHORIZED')
    const stillDetached = await call(api, '/sync/status', 'GET', undefined, target.id)
    assert.equal(stillDetached.hasToken, false)

    const emptyToken = await call(api, '/sync/token', 'POST', undefined, target.id, 201)
    assert.ok(emptyToken.token)
    const emptyPull = await call(api, '/sync/pull', 'POST', undefined, target.id)
    assert.equal(emptyPull.applied, false)
    assert.equal(emptyPull.summary, null)
    const stillThere = await call(api, '/workspaces/general/tasks', 'GET', undefined, target.id)
    assert.equal(stillThere.length, 1)
    const afterEmptyPull = await call(api, '/sync/status', 'GET', undefined, target.id)
    assert.equal(afterEmptyPull.hasToken, true)
    assert.equal(afterEmptyPull.lastPullAt, null)
    await call(api, '/sync/token', 'DELETE', undefined, target.id)

    const beforeCreations = tokenCreations
    storageAvailable = false
    const unavailable = await call(api, '/sync/token', 'POST', undefined, target.id, 503)
    assert.equal(unavailable.code, 'SAFE_STORAGE_UNAVAILABLE')
    assert.equal(tokenCreations, beforeCreations)
    storageAvailable = true

    assert.equal(tokenStore.exists(source.id), true)
    await call(api, `/profiles/${source.id}`, 'DELETE')
    assert.equal(tokenStore.exists(source.id), false)
  } finally {
    await api.close()
  }
})

test('isSyncOutOfDate detects remote commits newer than last pull or commit', () => {
  const base = {
    hasToken: true,
    online: true,
    tokenStorageError: null,
    serverLastCommitAt: null,
    lastCommitAt: null,
    lastPullAt: null,
    lastServerCommitAt: null
  }
  assert.equal(isSyncOutOfDate(base), false)
  assert.equal(isSyncOutOfDate({ ...base, serverLastCommitAt: '2026-11-27T12:00:00.000Z' }), true)
  assert.equal(
    isSyncOutOfDate({
      ...base,
      hasToken: false,
      serverLastCommitAt: '2026-11-27T12:00:00.000Z'
    }),
    false
  )
  assert.equal(
    isSyncOutOfDate({
      ...base,
      online: false,
      serverLastCommitAt: '2026-11-27T12:00:00.000Z'
    }),
    false
  )
  assert.equal(
    isSyncOutOfDate({
      ...base,
      tokenStorageError: 'erro',
      serverLastCommitAt: '2026-11-27T12:00:00.000Z'
    }),
    false
  )
  // Mesmo com clock local adiantado no pull, compara o timestamp do servidor quando disponível.
  assert.equal(
    isSyncOutOfDate({
      ...base,
      serverLastCommitAt: '2026-11-27T12:05:00.000Z',
      lastPullAt: '2026-11-27T12:30:00.000Z',
      lastServerCommitAt: '2026-11-27T12:00:00.000Z'
    }),
    true
  )
  assert.equal(
    isSyncOutOfDate({
      ...base,
      serverLastCommitAt: '2026-11-27T12:05:00.000Z',
      lastCommitAt: '2026-11-27T11:50:00.000Z',
      lastServerCommitAt: '2026-11-27T12:05:00.000Z'
    }),
    false
  )
  // Fallback para estados antigos sem lastServerCommitAt.
  assert.equal(
    isSyncOutOfDate({
      ...base,
      serverLastCommitAt: '2026-11-27T12:05:00.000Z',
      lastPullAt: '2026-11-27T12:00:00.000Z',
      lastServerCommitAt: null
    }),
    true
  )
  assert.equal(
    isSyncOutOfDate({
      ...base,
      serverLastCommitAt: '2026-11-27T12:00:00.000Z',
      lastPullAt: '2026-11-27T12:05:00.000Z',
      lastServerCommitAt: null
    }),
    false
  )
})
