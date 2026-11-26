import { load } from './helpers/load.mjs'
/* eslint-disable @typescript-eslint/explicit-function-return-type -- JavaScript test runner. */
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { test } from 'node:test'

const syncApi = load('src/services/syncApi.service.ts')
const TOKEN = 'f'.repeat(64)

async function readBody(request) {
  const chunks = []
  for await (const chunk of request) chunks.push(chunk)
  return Buffer.concat(chunks).toString('utf8')
}

async function startServer(handler) {
  const server = createServer((request, response) => {
    Promise.resolve(handler(request, response)).catch((error) => {
      response.writeHead(500).end(String(error))
    })
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise((resolve) => server.close(resolve))
  }
}

function json(response, status, body, headers = {}) {
  response.writeHead(status, { 'Content-Type': 'application/json', ...headers })
  response.end(JSON.stringify(body))
}

test('the client handles the happy path of every route', async () => {
  let stored = null
  const seen = []
  const external = await startServer(async (request, response) => {
    seen.push(`${request.method} ${request.url}`)
    if (request.url === '/health') return json(response, 200, { status: 'ok' })
    if (request.url === '/help') return json(response, 200, { detail: 'regras' })
    if (request.url === '/tokens' && request.method === 'POST')
      return json(response, 201, { token: TOKEN })
    if (request.url === '/tokens' && request.method === 'DELETE') {
      response.writeHead(204).end()
      return
    }
    if (request.url === '/last_commit')
      return json(response, 200, { last_commit: stored ? stored.updatedAt : null })
    if (request.url === '/data' && request.method === 'POST') {
      const body = JSON.parse(await readBody(request))
      stored = { data: body.data, updatedAt: '2026-01-01T00:00:00+00:00' }
      return json(response, 200, { updated_at: stored.updatedAt })
    }
    if (request.url === '/data' && request.method === 'GET')
      return json(response, 200, {
        data: stored ? stored.data : null,
        updated_at: stored ? stored.updatedAt : null
      })
    json(response, 404, { detail: 'not found' })
  })
  try {
    assert.equal(await syncApi.health(external.url), true)
    assert.equal(await syncApi.help(external.url), 'regras')
    assert.equal(await syncApi.createToken(external.url), TOKEN)
    assert.equal(await syncApi.lastCommit(external.url, TOKEN), null)
    assert.equal(
      await syncApi.commit(external.url, TOKEN, 'pacote-opaco'),
      '2026-01-01T00:00:00+00:00'
    )
    assert.deepEqual(await syncApi.pull(external.url, TOKEN), {
      data: 'pacote-opaco',
      updatedAt: '2026-01-01T00:00:00+00:00'
    })
    assert.equal(await syncApi.lastCommit(external.url, TOKEN), '2026-01-01T00:00:00+00:00')
    assert.equal(await syncApi.deleteToken(external.url, TOKEN), undefined)
    assert.ok(seen.includes('POST /tokens'))
    assert.ok(seen.includes('DELETE /tokens'))
  } finally {
    await external.close()
  }
})

test('the client maps 401, 413, 429 and invalid responses', async () => {
  let status = 401
  let headers = {}
  let body = { detail: 'x' }
  const external = await startServer((_request, response) => {
    json(response, status, body, headers)
  })
  try {
    await assert.rejects(syncApi.createToken(external.url), (error) => {
      assert.equal(error.code, 'SYNC_UNAUTHORIZED')
      assert.match(error.message, /Token inválido/)
      return true
    })

    status = 413
    await assert.rejects(syncApi.commit(external.url, TOKEN, 'x'), (error) => {
      assert.equal(error.code, 'SYNC_PACKAGE_TOO_LARGE')
      return true
    })

    status = 429
    headers = { 'Retry-After': '120' }
    await assert.rejects(syncApi.health(external.url), (error) => {
      assert.equal(error.code, 'SYNC_RATE_LIMITED')
      assert.match(error.message, /2 minutos/)
      return true
    })

    status = 200
    headers = {}
    body = { token: 'curto' }
    await assert.rejects(syncApi.createToken(external.url), (error) => {
      assert.equal(error.code, 'SYNC_API_ERROR')
      return true
    })
  } finally {
    await external.close()
  }
})

test('the client reports offline and interrupted responses', async () => {
  const external = await startServer((_request, response) => {
    response.writeHead(200, { 'Content-Type': 'text/plain' })
    response.end('not-json')
  })
  try {
    await assert.rejects(syncApi.health(external.url), (error) => {
      assert.equal(error.code, 'SYNC_API_ERROR')
      assert.match(error.message, /resposta inválida/)
      return true
    })
  } finally {
    await external.close()
  }

  const closed = await startServer((_request, response) => response.end())
  const url = closed.url
  await closed.close()
  await assert.rejects(syncApi.health(url), (error) => {
    assert.equal(error.code, 'SYNC_OFFLINE')
    return true
  })
})
