import { load } from './helpers/load.mjs'
/* eslint-disable @typescript-eslint/explicit-function-return-type -- JavaScript test runner. */
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'

const directory = mkdtempSync(join(tmpdir(), 'guil-auto-sync-'))
const { readApiConfig } = load('src/config/api.ts')
const { startServer } = load('src/server.ts')
const { DEFAULT_PREFERENCES } = load('src/shared/preferences.ts')
const tokenStore = load('src/services/syncToken.service.ts')

process.env.GUIL_API_PORT = '0'
process.env.GUIL_API_USER_DATA_PATH = directory
const config = readApiConfig({ userDataPath: directory })

const tokens = new Map()
let requestLog = []
const bases = []
let minimum = 1
let refresh = 7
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
    if (request.url === '/about') return send(200, { name: 'fake', auto_refresh: 7, auto_commit: 1 })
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
    if (request.url === '/last_commit')
      return send(200, { last_commit: entry.updatedAt, auto_refresh: refresh })
    if (request.url === '/data' && request.method === 'POST') {
      const payload = JSON.parse(await readBody(request))
      bases.push(payload.base_updated_at)
      if ('base_updated_at' in payload && payload.base_updated_at !== entry.updatedAt)
        return send(409, { detail: 'outdated' })
      entry.data = payload.data
      entry.updatedAt = new Date().toISOString()
      return send(200, { updated_at: entry.updatedAt, auto_commit: minimum })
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

const sends = () => requestLog.filter((line) => line === 'POST /data').length
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function waitForSends(count) {
  for (let attempt = 0; attempt < 80 && sends() < count; attempt += 1) await pause(100)
  assert.equal(sends(), count)
}

test('automatic sending follows changes and pauses when the server is ahead', async () => {
  const api = await startServer(config)
  try {
    const profile = await call(api, '/profiles', 'POST', { name: 'Auto', avatar: null }, null, 201)
    await call(api, `/profiles/${profile.id}/activate`, 'POST')
    const save = (syncAutoCommit) =>
      call(
        api,
        `/settings/${encodeURIComponent('app.preferences')}/value`,
        'PUT',
        {
          value: {
            ...DEFAULT_PREFERENCES,
            syncApiUrl: externalUrl,
            syncEnabled: true,
            syncAutoCommit
          }
        },
        profile.id
      )
    const addTask = (title) =>
      call(api, '/workspaces/general/tasks', 'POST', { title }, profile.id, 201)

    await save(false)
    const { token } = await call(api, '/sync/token', 'POST', undefined, profile.id, 201)
    await addTask('Antes de ligar')
    await pause(1500)
    assert.equal(sends(), 0)

    await save(true)
    await waitForSends(1)
    assert.deepEqual(bases, [null])

    // Sem mudança, nada é enviado.
    await pause(2500)
    assert.equal(sends(), 1)

    const sentAt = tokens.get(token).updatedAt
    await addTask('Segunda')
    await waitForSends(2)
    assert.equal(bases[1], sentAt)

    // Outro computador enviou: o automático não sobrescreve.
    tokens.get(token).updatedAt = new Date(Date.now() + 60_000).toISOString()
    await addTask('Terceira')
    await pause(2500)
    assert.equal(sends(), 2)

    // O envio manual substitui o servidor, sem `base_updated_at`, e o automático volta.
    await call(api, '/sync/commit', 'POST', undefined, profile.id)
    assert.equal(sends(), 3)
    assert.equal(bases[2], undefined)
    await addTask('Quarta')
    await waitForSends(4)

    // O servidor muda o tempo mínimo e informa na resposta do envio.
    minimum = 30
    await addTask('Quinta')
    await waitForSends(5)
    const status = await call(api, '/sync/status', 'GET', undefined, profile.id)
    assert.equal(status.autoCommitSeconds, 30)
    // O intervalo de conferência também muda pela própria consulta.
    refresh = 12
    const polled = await call(api, '/sync/status', 'GET', undefined, profile.id)
    assert.equal(polled.refreshSeconds, 12)
    await addTask('Sexta')
    await pause(2500)
    assert.equal(sends(), 5)
  } finally {
    await api.close()
  }
})
