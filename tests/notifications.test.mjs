/* eslint-disable @typescript-eslint/explicit-function-return-type -- JavaScript test runner. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { runInNewContext } from 'node:vm'
import { test } from 'node:test'
import ts from 'typescript'

function loadNotifications({ show = async () => {}, play = async () => {} } = {}) {
  const filename = resolve('src/renderer/src/services/notifications.ts')
  const code = ts.transpileModule(readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  }).outputText
  const module = { exports: {} }
  const playedSounds = []
  class MockAudio {
    constructor(source) {
      this.source = source
      playedSounds.push(source)
    }
    play() {
      return play()
    }
  }
  runInNewContext(code, {
    module,
    exports: module.exports,
    window: { api: { notifications: { show } } },
    document: { baseURI: 'app://guil/' },
    Audio: MockAudio,
    Error,
    URL
  })
  return { ...module.exports, playedSounds }
}

test('notification helper shows native content and uses the selected sound', async () => {
  const shown = []
  const { notify, playedSounds } = loadNotifications({
    show: async (...args) => shown.push(args)
  })

  await notify({ title: 'Título', description: 'Descrição', sound: 'pomodoro' })

  assert.deepEqual(shown, [['Título', 'Descrição']])
  assert.deepEqual(playedSounds, ['app://guil/sounds/notifications/POMODORO-COMPLETE.wav'])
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
