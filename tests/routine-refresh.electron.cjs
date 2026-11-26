/* eslint-disable @typescript-eslint/explicit-function-return-type -- Electron integration runner. */
/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS Electron main entry. */
const electron = require('electron')
const { app, BrowserWindow } = electron
const { EventEmitter } = require('node:events')
const Module = require('node:module')
const assert = require('node:assert/strict')
const { mkdtempSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join, resolve } = require('node:path')
const rendererDataBootstrap = require('./helpers/renderer-data.cjs')

app.setPath('userData', mkdtempSync(join(tmpdir(), 'guil-routine-refresh-')))
app.setAppPath(resolve('.'))
BrowserWindow.prototype.show = function () {
  /* Keep the test window hidden. */
}
const notifications = []
const nativeNotifications = []
class MockNotification extends EventEmitter {
  static isSupported() {
    return true
  }
  constructor(options) {
    super()
    this.options = options
    nativeNotifications.push(this)
    notifications.push({ title: options.title, description: options.body })
  }
  show() {
    queueMicrotask(() => this.emit('show'))
  }
}
const originalLoad = Module._load
Module._load = function (name, ...args) {
  if (name === 'electron') return { ...electron, Notification: MockNotification }
  return originalLoad.call(this, name, ...args)
}
require('../out/main/index.js')
Module._load = originalLoad

const delay = (ms) => new Promise((done) => setTimeout(done, ms))
let window
const evaluate = (code) => window.webContents.executeJavaScript(code, true)
async function waitFor(code, timeout = 15000) {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    if (await evaluate(code)) return
    await delay(100)
  }
  throw new Error(`Timed out: ${code}`)
}

app.whenReady().then(async () => {
  try {
    while (!window) {
      window = BrowserWindow.getAllWindows()[0]
      if (!window) await delay(100)
    }
    window.webContents.setBackgroundThrottling(false)
    await waitFor(`!!document.querySelector('.profile-add')`)
    await evaluate(rendererDataBootstrap())
    await evaluate(`(async () => {
      const profile = await window.__testData.profiles.save({ name: 'Routine refresh', avatar: null });
      await window.__testData.profiles.activate(profile.id);
    })()`)
    window.reload()
    await waitFor(`!!document.querySelector('.task-empty-state')`)
    await evaluate(rendererDataBootstrap())
    await evaluate(`(async () => {
      window.__newTaskSounds = 0;
      window.__notificationSounds = 0;
      window.__notificationVolumes = [];
      const originalPlay = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () {
        if (this.src.endsWith('/sounds/ui/NEW-TASK.wav')) window.__newTaskSounds++;
        if (this.src.endsWith('/sounds/notifications/GENERIC-NOTIFICATION.wav')) {
          window.__notificationSounds++;
          window.__notificationVolumes.push(this.volume);
        }
        return originalPlay.call(this);
      };
      window.__taskEntryAnimations = 0;
      window.__taskEntryObserver = new MutationObserver(() => {
        if (document.querySelector('.task-entering')) window.__taskEntryAnimations++;
      });
      window.__taskEntryObserver.observe(document.querySelector('.task-list'), {
        subtree: true, childList: true, attributes: true, attributeFilter: ['class']
      });
      const profile = await window.__testData.profiles.selected();
      window.__testClient.setProfileContext(profile.id);
      const at = new Date(Date.now() + 2000).toISOString();
      await window.__testData.routines.save({
        id: crypto.randomUUID(), name: 'Worker refresh', description: '',
        startsAt: at, endsAt: null, runImmediately: true, status: 'waiting',
        items: [{
          id: crypto.randomUUID(), frequency: 'once', interval: 1, unit: 'minutes',
          weekdays: [], dailyTime: '09:00', status: 'active', nextRunAt: null, addedAt: at,
          content: {
            title: 'Task from background routine', description: '', priority: null,
            estimatedSeconds: null, tagIds: [], subtasks: [],
            startScheduleMode: null, startDayOffset: null, startFixedTime: null, startElapsedMinutes: null,
            dueScheduleMode: null, dueDayOffset: null, dueFixedTime: null, dueElapsedMinutes: null
          }
        }]
      });
      window.__routineRefreshMarker = true;
    })()`)
    assert.equal(
      await evaluate(
        `document.querySelector('.task-list').textContent.includes('Task from background routine')`
      ),
      false
    )
    await waitFor(
      `document.querySelector('.task-list').textContent.includes('Task from background routine')`,
      90000
    )
    assert.equal(await evaluate(`window.__routineRefreshMarker`), true)
    assert.equal(await evaluate(`window.__newTaskSounds`), 1)
    assert.equal(await evaluate(`window.__notificationSounds`), 1)
    assert.equal(notifications.length, 1)
    assert.equal(notifications[0].title, 'Nova tarefa criada pela rotina')
    assert.ok(notifications[0].description.includes('Task from background routine'))
    assert.ok(await evaluate(`window.__taskEntryAnimations > 0`))
    await waitFor(`!document.querySelector('.task-entering')`)
    window.webContents.send('app:routine-tasks-created')
    await delay(500)
    assert.equal(await evaluate(`window.__newTaskSounds`), 1)
    assert.equal(await evaluate(`window.__testData.tasks.list().then(tasks => tasks.length)`), 1)
    await evaluate(`document.querySelector('button[aria-label="Configurações"]').click()`)
    await waitFor(`!document.querySelector('.task-list')`)
    await evaluate(`(async () => {
      const routine = (await window.__testData.routines.list())[0];
      const at = new Date(Date.now() - 1000).toISOString();
      await window.__testData.routines.save({
        ...routine, id: crypto.randomUUID(), name: 'Outside workspace', startsAt: at, status: 'active',
        items: routine.items.map(item => ({
          ...item, id: crypto.randomUUID(), addedAt: at, status: 'active', nextRunAt: null
        }))
      });
    })()`)
    await waitFor(`window.__notificationSounds === 2`)
    assert.equal(notifications.length, 2)
    assert.ok(notifications[1].description.includes('Outside workspace'))
    assert.equal(await evaluate(`window.__newTaskSounds`), 1)
    // A native click must restore the app and navigate from Settings to the task dialog.
    const taskId = await evaluate(`window.__testData.tasks.list().then(tasks => tasks[0].id)`)
    window.webContents.send('notifications:requested', {
      title: 'Open task',
      description: 'Task details',
      sound: 'none',
      icon: resolve('resources/icon.ico'),
      target: { section: 'home', taskId }
    })
    await waitFor(
      `document.querySelector('button[aria-label="Configurações"][aria-current="page"]') !== null`
    )
    for (let i = 0; nativeNotifications.length < 3 && i < 100; i++) await delay(50)
    assert.equal(nativeNotifications[2].options.icon, resolve('resources/icon.ico'))
    nativeNotifications[2].emit('click')
    await waitFor(`!!document.querySelector('[aria-labelledby="task-dialog-title"]')`)
    await evaluate(`document.querySelector('button[aria-label="Fechar detalhes"]').click()`)
    window.webContents.send('notifications:requested', {
      title: 'Open routines',
      description: 'Routine list',
      sound: 'none',
      target: { section: 'routines' }
    })
    for (let i = 0; nativeNotifications.length < 4 && i < 100; i++) await delay(50)
    nativeNotifications[3].emit('click')
    await waitFor(`!!document.querySelector('button[aria-label="Rotinas"][aria-current="page"]')`)
    window.webContents.send('notifications:requested', {
      title: 'Audio only',
      description: '',
      soundOnly: true,
      volume: 25
    })
    await waitFor(`window.__notificationSounds === 3`)
    assert.equal(nativeNotifications.length, 4)
    assert.equal(await evaluate(`window.__notificationVolumes.at(-1)`), 0.25)
    // Check the real main-process visibility query without displaying the test window.
    window.isVisible = () => true
    window.isMinimized = () => false
    window.webContents.send('notifications:requested', {
      title: 'Suppressed',
      description: '',
      onlyWhenMinimized: true
    })
    await delay(300)
    assert.equal(nativeNotifications.length, 4)
    assert.equal(await evaluate(`window.__notificationSounds`), 3)
    window.isMinimized = () => true
    window.webContents.send('notifications:requested', {
      title: 'Minimized',
      description: '',
      onlyWhenMinimized: true
    })
    await waitFor(`window.__notificationSounds === 4`)
    assert.equal(nativeNotifications.length, 5)
    window.isMinimized = () => false
    window.isVisible = () => false
    window.webContents.send('notifications:requested', {
      title: 'Hidden in tray',
      description: '',
      sound: 'none',
      onlyWhenMinimized: true,
      target: { section: 'home', taskId: 'deleted-task' }
    })
    for (let i = 0; nativeNotifications.length < 6 && i < 100; i++) await delay(50)
    assert.equal(nativeNotifications.length, 6)
    nativeNotifications[5].emit('click')
    await waitFor(
      `document.querySelector('.task-error')?.textContent.includes('não foi encontrada')`
    )
    assert.equal(
      await evaluate(`!!document.querySelector('[aria-labelledby="task-dialog-title"]')`),
      false
    )
    console.log(
      'PASS: routine refresh, notification icons, task/screen clicks, volume, soundOnly and onlyWhenMinimized.'
    )
    app.exit(0)
  } catch (error) {
    console.error(error)
    app.exit(1)
  }
})
