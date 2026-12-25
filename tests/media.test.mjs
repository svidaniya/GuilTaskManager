/* eslint-disable @typescript-eslint/explicit-function-return-type -- Media IPC/protocol integration with a simulated Electron shell. */
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createRequire } from 'node:module'
import { mkdtemp, readFile, writeFile, mkdir, open, rm, readdir } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve, dirname, join, basename } from 'node:path'
import { runInNewContext } from 'node:vm'
import { after, test } from 'node:test'
import ts from 'typescript'
import { load } from './helpers/load.mjs'

const media = load('src/shared/media.ts')
const { workspaceMusicDirectory, workspaceBackgroundDirectory } = load('src/config/media.ts')
const { DEFAULT_PREFERENCES, validatePreferences } = load('src/shared/preferences.ts')
const directory = await mkdtemp(join(tmpdir(), 'guil-media-test-'))
after(async () => {
  assert.equal(dirname(resolve(directory)), resolve(tmpdir()))
  assert.ok(basename(directory).startsWith('guil-media-test-'))
  await rm(directory, { recursive: true, force: true })
})

const protocols = new Map()
const handlers = new Map()
let dialogResult = { canceled: true, filePaths: [] }
let dialogOptions
const electron = {
  app: {
    requestSingleInstanceLock: () => true,
    on: () => undefined,
    whenReady: () => ({ then: () => ({ catch: () => undefined }) }),
    getPath: () => directory
  },
  protocol: {
    registerSchemesAsPrivileged: () => undefined,
    handle: (name, callback) => protocols.set(name, callback)
  },
  ipcMain: { handle: (name, callback) => handlers.set(name, callback) },
  dialog: {
    showOpenDialog: async (options) => {
      dialogOptions = options
      return dialogResult
    }
  }
}

// Invoke the actual local registration functions without starting the API or a desktop window.
const filename = resolve('src/main/index.ts')
const source =
  readFileSync(filename, 'utf8') + '\nexport { registerMediaProtocols, registerMediaHandlers }'
const module = { exports: {} }
const external = createRequire(filename)
runInNewContext(
  ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true
    }
  }).outputText,
  {
    module,
    exports: module.exports,
    __dirname: dirname(filename),
    process,
    console,
    Buffer,
    URL,
    Response,
    Uint8Array,
    Error,
    require: (name) => {
      if (name === 'electron') return electron
      if (name === '../server') return {}
      if (name === '../shared/i18n') return load('src/shared/i18n/index.ts')
      if (name === '../services/notifications') return { setNotificationSender: () => undefined }
      if (name === '@electron-toolkit/utils') return { is: { dev: true } }
      return name.startsWith('.') ? load(resolve(dirname(filename), name) + '.ts') : external(name)
    }
  }
)
module.exports.registerMediaProtocols()
module.exports.registerMediaHandlers()
const invoke = (name, ...args) => handlers.get(name)(null, ...args)
const serve = (scheme, url) => protocols.get(scheme)({ url })

test('audio imports and protocols share formats, MIME types and the configured directory', async () => {
  assert.equal((await invoke('app:workspace-music:import')).value, null)
  for (const extension of media.WORKSPACE_AUDIO_EXTENSIONS) {
    const sourcePath = join(directory, `input.${extension.toUpperCase()}`)
    const bytes = Buffer.from(`audio fixture ${extension}`)
    await writeFile(sourcePath, bytes)
    dialogResult = { canceled: false, filePaths: [sourcePath] }
    const imported = await invoke('app:workspace-music:import')
    assert.equal(imported.ok, true, imported.error)
    assert.deepEqual(
      Array.from(dialogOptions.filters[0].extensions),
      media.WORKSPACE_AUDIO_EXTENSIONS
    )
    const stored = join(
      workspaceMusicDirectory(directory),
      basename(new URL(imported.value.url).pathname)
    )
    assert.deepEqual(await readFile(stored), bytes)
    const response = await serve('guil-music', imported.value.url)
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('Content-Type'), media.WORKSPACE_AUDIO_MIME_TYPES[extension])
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes)
    assert.doesNotThrow(() =>
      validatePreferences({
        ...DEFAULT_PREFERENCES,
        workspaceMusicCustomUrl: imported.value.url,
        workspaceMusicCustomName: imported.value.name
      })
    )
  }
})

test('audio rejects unsupported formats and files above the shared 100 MB limit', async () => {
  dialogResult = { canceled: false, filePaths: [join(directory, 'not-audio.exe')] }
  assert.equal((await invoke('app:workspace-music:import')).ok, false)
  const largePath = join(directory, 'large.mp3')
  const file = await open(largePath, 'w')
  await file.truncate(media.MAX_WORKSPACE_AUDIO_SIZE_BYTES + 1)
  await file.close()
  const before = await readdir(workspaceMusicDirectory(directory))
  dialogResult = { canceled: false, filePaths: [largePath] }
  const result = await invoke('app:workspace-music:import')
  assert.equal(result.ok, false)
  assert.match(result.error, new RegExp(`${media.MAX_WORKSPACE_AUDIO_SIZE_MB} MB`))
  assert.deepEqual(await readdir(workspaceMusicDirectory(directory)), before)
})

test('background import, read and deletion use the same paths and MIME definitions', async () => {
  const samples = {
    png: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j4XcAAAAASUVORK5CYII=',
      'base64'
    ),
    jpg: Buffer.from([0xff, 0xd8, 0xff, 0xd9]),
    webp: Buffer.from('RIFF0000WEBP')
  }
  for (const [extension, mime] of Object.entries(media.WORKSPACE_BACKGROUND_MIME_TYPES)) {
    const bytes = samples[extension]
    const imported = await invoke(
      'app:workspace-background:import',
      `data:${mime};base64,${bytes.toString('base64')}`,
      `sample.${extension}`
    )
    assert.equal(imported.ok, true, imported.error)
    const stored = join(
      workspaceBackgroundDirectory(directory),
      basename(new URL(imported.value.source).pathname)
    )
    assert.deepEqual(await readFile(stored), bytes)
    const response = await serve('guil-background', imported.value.source)
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('Content-Type'), mime)
    assert.match(response.headers.get('Cache-Control'), /immutable/)
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes)
    assert.doesNotThrow(() =>
      validatePreferences({
        ...DEFAULT_PREFERENCES,
        workspaceBackgroundImages: [imported.value],
        workspaceBackgroundImageIndex: 0
      })
    )
    assert.equal(
      (await invoke('app:workspace-background:delete', imported.value.source)).value,
      true
    )
    assert.equal((await serve('guil-background', imported.value.source)).status, 404)
    assert.equal(
      (await invoke('app:workspace-background:delete', imported.value.source)).value,
      false
    )
  }
})

test('invalid images and traversal requests cannot read or delete files outside media folders', async () => {
  const id = randomUUID()
  const outside = join(directory, `${id}.png`)
  await writeFile(outside, 'keep')
  const badImage = await invoke(
    'app:workspace-background:import',
    'data:image/png;base64,aW52YWxpZA==',
    'bad.png'
  )
  assert.equal(badImage.ok, false)
  assert.equal(
    (
      await invoke(
        'app:workspace-background:import',
        'data:image/svg+xml;base64,PHN2Zy8+',
        'bad.svg'
      )
    ).ok,
    false
  )
  for (const url of [
    `guil-background://workspace/%2e%2e%2f${id}.png`,
    `guil-background://other/${id}.png`,
    `guil-music://workspace/${id}.png`,
    `guil-background://workspace/${id}.svg`,
    `guil-background://workspace/%ZZ.png`
  ]) {
    assert.equal((await serve('guil-background', url)).status, 404)
    assert.equal((await invoke('app:workspace-background:delete', url)).ok, false)
  }
  for (const url of [
    `guil-music://workspace/%2e%2e%2f${id}.mp3`,
    `guil-music://other/${id}.mp3`,
    `guil-music://workspace/${id}.exe`
  ]) {
    assert.equal((await serve('guil-music', url)).status, 404)
  }
  assert.equal(await readFile(outside, 'utf8'), 'keep')
  await mkdir(workspaceBackgroundDirectory(directory), { recursive: true })
  assert.equal((await invoke('app:workspace-background:delete', `file://${outside}`)).ok, false)
})
