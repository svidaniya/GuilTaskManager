/* eslint-disable @typescript-eslint/explicit-function-return-type -- Electron integration runner. */
/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS Electron main entry. */
const { app, BrowserWindow, dialog } = require('electron')
const assert = require('node:assert/strict')
const { existsSync, mkdtempSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join, resolve } = require('node:path')
const { createServer } = require('node:net')
const rendererDataBootstrap = require('./helpers/renderer-data.cjs')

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
    await window.webContents.executeJavaScript(rendererDataBootstrap())
    const result = await window.webContents.executeJavaScript(`(async () => {
      const data = window.__testData;
      const first = await data.profiles.save({ name: 'Packaged', avatar: null });
      const second = await data.profiles.save({ name: 'Isolated', avatar: null });
      await data.profiles.activate(first.id);
      const task = await data.tasks.create({ title: 'Packaged CRUD' });
      await data.tasks.complete(task.id);
      if (!(await data.tasks.list())[0].completedAt) throw new Error('Task was not completed');
      await data.profiles.activate(second.id);
      if ((await data.tasks.list()).length) throw new Error('Profiles share data');
      await data.profiles.activate(first.id);
      if ((await data.tasks.list())[0].id !== task.id) throw new Error('Task was lost');
      await data.tasks.delete(task.id);
      return first.id;
    })()`)
    assert.equal(
      existsSync(join(app.getPath('userData'), 'api', 'profiles', result + '.sqlite')),
      true
    )
    const health = await fetch(baseUrl + '/health').then((response) => response.json())
    assert.deepEqual(health, { data: { status: 'ok' } })
    assert.equal(
      await window.webContents.executeJavaScript(
        `['tasks', 'storage', 'profiles', 'tracker', 'routines'].some(key => key in window.api)`
      ),
      false
    )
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
