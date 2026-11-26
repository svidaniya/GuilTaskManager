/* eslint-disable @typescript-eslint/explicit-function-return-type -- Electron integration runner. */
/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS Electron main entry. */
const { app, BrowserWindow, dialog } = require('electron')
const assert = require('node:assert/strict')
const { existsSync, mkdtempSync, readFileSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join, resolve } = require('node:path')
const { createServer } = require('node:net')
const ts = require('typescript')

const directory = mkdtempSync(join(tmpdir(), 'guil-api-electron-'))
app.setPath('userData', directory)
process.env.GUIL_API_PORT = '0'
BrowserWindow.prototype.show = function () {
  /* Keep the test window hidden. */
}
dialog.showErrorBox = (title, message) => {
  console.error(`${title}: ${message}`)
  app.exit(1)
}
const packagedArgument = process.argv.find((argument) => argument.startsWith('--packaged='))
if (packagedArgument) {
  const archive = resolve(packagedArgument.slice('--packaged='.length))
  assert.equal(existsSync(join(archive, 'node_modules/prisma/package.json')), true)
  assert.equal(
    existsSync(join(`${archive}.unpacked`, 'node_modules/@prisma/engines/package.json')),
    true
  )
  const nativePaths = [
    'node_modules/better-sqlite3/build/Release/better_sqlite3.node',
    'node_modules/@prisma/adapter-better-sqlite3/node_modules/better-sqlite3/build/Release/better_sqlite3.node'
  ]
  assert.ok(nativePaths.some((path) => existsSync(join(`${archive}.unpacked`, path))))
  Object.defineProperty(app, 'isPackaged', { value: true })
  app.setAppPath(archive)
  require(join(archive, 'out/main/index.js'))
} else {
  app.setAppPath(resolve('.'))
  require('../out/main/index.js')
}

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const rendererErrors = []
let baseUrl
const timeout = setTimeout(() => {
  console.error('Electron API test timed out')
  app.exit(1)
}, 60000)
app.whenReady().then(async () => {
  try {
    let window
    for (let attempt = 0; attempt < 100; attempt++) {
      window = BrowserWindow.getAllWindows()[0]
      if (window) break
      await delay(100)
    }
    assert.ok(window)
    window.webContents.on('console-message', (event) => {
      if (event.level === 'error') rendererErrors.push(event.message)
    })
    if (window.webContents.isLoading())
      await new Promise((resolve) => window.webContents.once('did-finish-load', resolve))
    baseUrl = await window.webContents.executeJavaScript('window.api.getApiBaseUrl()')
    const client = ts.transpileModule(readFileSync('src/renderer/src/api/client.ts', 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
    }).outputText
    const health = await window.webContents.executeJavaScript(`(() => {
      const exports = {};
      ${client}
      return exports.request('/health');
    })()`)
    assert.deepEqual(health, { data: { status: 'ok' } })
    assert.equal(existsSync(join(app.getPath('userData'), 'api', 'guil.sqlite')), true)
    const task = await window.webContents.executeJavaScript(`(async () => {
      const exports = {};
      ${client}
      const created = await exports.request('/tasks', { method: 'POST', body: JSON.stringify({ title: 'Packaged CRUD' }) });
      const task = created.data;
      const updated = await exports.request('/tasks/' + task.id + '/done', { method: 'PATCH' });
      if (!updated.data.completedAt) throw new Error('Task was not completed');
      const read = await exports.request('/tasks/' + task.id);
      await exports.request('/tasks/' + task.id, { method: 'DELETE' });
      return read.data;
    })()`)
    assert.equal(task.title, 'Packaged CRUD')
    assert.deepEqual(rendererErrors, [])
    app.quit()
  } catch (error) {
    console.error(error)
    app.exit(1)
  }
})
app.on('will-quit', (event) => {
  event.preventDefault()
  const address = new URL(baseUrl)
  const probe = createServer()
  probe.once('error', (error) => {
    console.error(error)
    app.exit(1)
  })
  probe.listen(Number(address.port), address.hostname, () => {
    probe.close(() => {
      clearTimeout(timeout)
      console.log(
        'PASS: migrations on a new userData database, Prisma CRUD via HTTP, /health and port release on quit.'
      )
      app.exit(0)
    })
  })
})
