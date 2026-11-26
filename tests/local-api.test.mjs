/* eslint-disable @typescript-eslint/explicit-function-return-type -- JavaScript test runner. */
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import { createServer } from 'node:net'
import { after, test } from 'node:test'
import ts from 'typescript'

const require = createRequire(import.meta.url)
const modules = new Map()
function load(entry) {
  const filename = resolve(entry)
  if (modules.has(filename)) return modules.get(filename)
  const code = ts.transpileModule(readFileSync(filename, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true
    }
  }).outputText
  const module = { exports: {} }
  modules.set(filename, module.exports)
  runInNewContext(code, {
    module,
    exports: module.exports,
    process,
    console,
    URL,
    require: (name) => {
      if (!name.startsWith('.')) return require(name)
      const path = resolve(dirname(filename), name)
      const candidates = [`${path}.ts`, path.replace(/\.js$/, '.ts'), join(path, 'index.ts')]
      return load(
        candidates.find((candidate) => existsSync(candidate) && statSync(candidate).isFile())
      )
    }
  })
  return module.exports
}

const directory = mkdtempSync(join(tmpdir(), 'guil-local-api-'))
const { readApiConfig } = load('src/config/api.ts')
const { startServer } = load('src/server.ts')
const { getPrismaClient } = load('src/prisma/client.ts')
const previousPort = process.env.GUIL_API_PORT
const previousPath = process.env.GUIL_API_USER_DATA_PATH
process.env.GUIL_API_PORT = '0'
process.env.GUIL_API_USER_DATA_PATH = directory
const config = readApiConfig({ isPackaged: true, userDataPath: directory })

after(() => {
  for (const [key, value] of [
    ['GUIL_API_PORT', previousPort],
    ['GUIL_API_USER_DATA_PATH', previousPath]
  ]) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
  assert.equal(dirname(resolve(directory)), resolve(tmpdir()))
  assert.ok(basename(directory).startsWith('guil-local-api-'))
  rmSync(directory, { recursive: true, force: true })
})

test('API connects to a new empty database, handles HTTP/CORS errors and releases its port', async () => {
  assert.equal(existsSync(config.databasePath), false)
  const api = await startServer(config)
  try {
    const url = new URL(api.baseUrl)
    assert.equal(url.hostname, config.host)
    assert.ok(Number(url.port) > 0)
    assert.equal(getPrismaClient(config.databaseUrl), getPrismaClient())
    const response = await fetch(`${api.baseUrl}/health`, { headers: { Origin: 'null' } })
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('access-control-allow-origin'), 'null')
    assert.deepEqual(await response.json(), { status: 'ok' })
    assert.equal(existsSync(config.databasePath), true)
    assert.equal(config.databasePath, join(directory, 'api', 'guil.sqlite'))
    const denied = await fetch(`${api.baseUrl}/health`, {
      headers: { Origin: 'https://example.com' }
    })
    assert.equal(denied.status, 403)
    assert.equal(denied.headers.has('access-control-allow-origin'), false)
    const preflight = await fetch(`${api.baseUrl}/health`, {
      method: 'OPTIONS',
      headers: { Origin: 'null', 'Access-Control-Request-Method': 'GET' }
    })
    assert.equal(preflight.status, 204)
    const missing = await fetch(`${api.baseUrl}/missing`)
    assert.equal(missing.status, 404)
    assert.deepEqual(await missing.json(), { error: 'Rota não encontrada.' })
    const malformed = await fetch(`${api.baseUrl}/missing`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{'
    })
    assert.equal(malformed.status, 400)
    assert.deepEqual(await malformed.json(), { error: 'JSON inválido.' })
  } finally {
    await api.close()
    await api.close()
  }
  await assert.rejects(fetch(`${api.baseUrl}/health`, { signal: AbortSignal.timeout(2000) }))
})

test('an occupied port rejects startup and a configured dev origin is the only accepted origin', async () => {
  const occupied = createServer()
  await new Promise((resolve) => occupied.listen(0, config.host, resolve))
  try {
    await assert.rejects(startServer({ ...config, port: occupied.address().port }), {
      code: 'EADDRINUSE'
    })
  } finally {
    await new Promise((resolve) => occupied.close(resolve))
  }
  const rendererUrl = 'http://localhost:5173'
  const api = await startServer({ ...config, rendererOrigin: rendererUrl })
  try {
    const allowed = await fetch(`${api.baseUrl}/health`, { headers: { Origin: rendererUrl } })
    assert.equal(allowed.status, 200)
    assert.equal(allowed.headers.get('access-control-allow-origin'), rendererUrl)
    const denied = await fetch(`${api.baseUrl}/health`, { headers: { Origin: 'null' } })
    assert.equal(denied.status, 403)
  } finally {
    await api.close()
  }
})

test('config rejects invalid ports and relative CLI userData overrides', () => {
  for (const port of ['-1', '65536', '1.5', '', 'abc']) {
    process.env.GUIL_API_PORT = port
    assert.throws(
      () => readApiConfig({ isPackaged: true, userDataPath: directory }),
      /GUIL_API_PORT/
    )
  }
  process.env.GUIL_API_PORT = '0'
  process.env.GUIL_API_USER_DATA_PATH = 'relative-userData'
  assert.throws(() => readApiConfig(), /absoluto/)
  delete process.env.GUIL_API_USER_DATA_PATH
  const production = readApiConfig({ isPackaged: true, userDataPath: directory })
  assert.equal(production.databasePath, join(directory, 'api', 'guil.sqlite'))
  assert.equal(production.environment, 'production')
})
