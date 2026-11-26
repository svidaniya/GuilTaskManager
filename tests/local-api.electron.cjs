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
  assert.equal(existsSync(join(archive, 'node_modules/prisma/package.json')), false)
  assert.equal(existsSync(join(archive, 'node_modules/@prisma/engines/package.json')), false)
  assert.equal(
    existsSync(
      join(`${archive}.unpacked`, 'node_modules/better-sqlite3/build/Release/better_sqlite3.node')
    ),
    true
  )
  Object.defineProperty(app, 'isPackaged', { value: true })
  app.setAppPath(archive)
  require(join(archive, 'out/main/index.js'))
} else {
  require('../out/main/index.js')
}

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const rendererErrors = []
let baseUrl
const timeout = setTimeout(() => {
  console.error('Electron API test timed out')
  app.exit(1)
}, 20000)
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
    assert.deepEqual(health, { status: 'ok' })
    assert.equal(existsSync(join(app.getPath('userData'), 'api', 'guil.sqlite')), true)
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
        'PASS: Prisma 7 + adapter connects, creates the database in userData, /health responds and quit releases the port.'
      )
      app.exit(0)
    })
  })
})
