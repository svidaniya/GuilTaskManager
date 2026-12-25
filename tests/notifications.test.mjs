/* eslint-disable @typescript-eslint/explicit-function-return-type -- JavaScript test runner. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { runInNewContext } from 'node:vm'
import { test } from 'node:test'
import ts from 'typescript'
import { load } from './helpers/load.mjs'

function loadNotifications({
  show = async () => {},
  play = async () => {},
  isMinimized = async () => false
} = {}) {
  const filename = resolve('src/renderer/src/services/notifications.ts')
  const code = ts.transpileModule(readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  }).outputText
  const module = { exports: {} }
  const playedSounds = []
  const playedVolumes = []
  class MockAudio {
    constructor(source) {
      this.source = source
      playedSounds.push(source)
    }
    play() {
      playedVolumes.push(this.volume)
      return play()
    }
  }
  runInNewContext(code, {
    module,
    exports: module.exports,
    window: { api: { notifications: { show, isMinimized } } },
    document: { baseURI: 'app://guil/' },
    Audio: MockAudio,
    Error,
    URL,
    require: (name) => {
      if (name === '../../../shared/notifications') return load('src/shared/notifications.ts')
      if (name === '../config/audio') return load('src/renderer/src/config/audio.ts')
      if (name === '../../../shared/i18n') return load('src/shared/i18n/index.ts')
      assert.equal(name, '../components/uiSounds')
      return { getUiSoundsVolume: () => 1 }
    }
  })
  return { ...module.exports, playedSounds, playedVolumes }
}

test('notification helper shows native content and uses the selected sound', async () => {
  const shown = []
  const { notify, playedSounds } = loadNotifications({
    show: async (...args) => shown.push(args)
  })

  await notify({ title: 'Título', description: 'Descrição', sound: 'pomodoro' })

  assert.deepEqual(shown, [[{ title: 'Título', description: 'Descrição', sound: 'pomodoro' }]])
  assert.deepEqual(playedSounds, ['app://guil/sounds/notifications/POMODORO-COMPLETE.wav'])
})

test('backend notify forwards the same options to the renderer for every sound', async () => {
  const backend = load('src/services/notifications.ts')
  await assert.rejects(
    backend.notify({ title: 'Unavailable', description: 'No sender' }),
    /inicializado/
  )
  const shown = []
  const renderer = loadNotifications({ show: async (...args) => shown.push(args) })
  let delivery
  backend.setNotificationSender((options) => {
    delivery = renderer.notify(options)
  })
  for (const sound of ['generic', 'pomodoro', 'attention', 'none']) {
    await backend.notify({ title: sound, description: 'From backend', sound })
    await delivery
  }
  assert.deepEqual(
    shown,
    ['generic', 'pomodoro', 'attention', 'none'].map((sound) => [
      { title: sound, description: 'From backend', sound }
    ])
  )
  assert.deepEqual(renderer.playedSounds, [
    'app://guil/sounds/notifications/GENERIC-NOTIFICATION.wav',
    'app://guil/sounds/notifications/POMODORO-COMPLETE.wav',
    'app://guil/sounds/ui/ATENTION-SOUND.mp3'
  ])
  backend.setNotificationSender(() => {
    throw new Error('Window unavailable')
  })
  await assert.rejects(
    backend.notify({ title: 'Unavailable', description: 'No window' }),
    /Window unavailable/
  )
})

test('notification helper defaults to the generic sound and supports silent notifications', async () => {
  const { notify, playedSounds: defaultSounds } = loadNotifications()
  await notify({ title: 'Título', description: 'Descrição' })
  assert.deepEqual(defaultSounds, ['app://guil/sounds/notifications/GENERIC-NOTIFICATION.wav'])

  const { notify: notifySilently, playedSounds: silentSounds } = loadNotifications()
  await notifySilently({ title: 'Título', description: 'Descrição', sound: 'none' })
  assert.deepEqual(silentSounds, [])
})

test('notification helper reports delivery and sound failures', async () => {
  const { notify } = loadNotifications({
    show: async () => {
      throw new Error('sem permissão')
    },
    play: async () => {
      throw new Error('arquivo ausente')
    }
  })

  await assert.rejects(
    notify({ title: 'Título', description: 'Descrição' }),
    /notificação: sem permissão e som em sounds\/notifications\/GENERIC-NOTIFICATION\.wav: arquivo ausente/
  )
})

test('soundOnly suppresses the native notification and supports a per-notification volume', async () => {
  const shown = []
  const helper = loadNotifications({ show: async (options) => shown.push(options) })
  await helper.notify({ title: 'Audio', description: '', soundOnly: true, volume: 25 })
  assert.equal(shown.length, 0)
  assert.deepEqual(helper.playedVolumes, [0.25])
  await helper.notify({ title: 'Muted', description: '', volume: 0 })
  assert.deepEqual(helper.playedVolumes, [0.25, 0])
  assert.equal(shown.length, 1)
})

test('onlyWhenMinimized suppresses both delivery and audio while the window is open', async () => {
  for (const minimized of [false, true]) {
    const shown = []
    const helper = loadNotifications({
      show: async (options) => shown.push(options),
      isMinimized: async () => minimized
    })
    await helper.notify({ title: 'Conditional', description: '', onlyWhenMinimized: true })
    assert.equal(shown.length, minimized ? 1 : 0)
    assert.equal(helper.playedSounds.length, minimized ? 1 : 0)
  }
})

test('icons and click targets survive forwarding; invalid options have no side effects', async () => {
  const backend = load('src/services/notifications.ts')
  const shown = []
  const renderer = loadNotifications({ show: async (options) => shown.push(options) })
  let delivery
  backend.setNotificationSender((options) => {
    delivery = renderer.notify(options)
  })
  const options = {
    title: 'Task',
    description: 'Click to open',
    icon: 'C:/icons/task.png',
    target: { section: 'home', taskId: 'task-1' },
    volume: 50
  }
  await backend.notify(options)
  await delivery
  assert.deepEqual(shown, [options])
  assert.deepEqual(renderer.playedVolumes, [0.5])
  for (const invalid of [
    { volume: -1 },
    { volume: 101 },
    { volume: NaN },
    { volume: '50' },
    { sound: 'invalid' },
    { icon: 42 },
    { target: { section: 'unknown' } },
    { target: { section: 'routines', taskId: 'task-1' } },
    { soundOnly: 'yes' }
  ]) {
    await assert.rejects(renderer.notify({ ...options, ...invalid }))
    await assert.rejects(backend.notify({ ...options, ...invalid }))
  }
  assert.equal(shown.length, 1)
})
