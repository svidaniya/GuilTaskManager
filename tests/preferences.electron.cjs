/* eslint-disable @typescript-eslint/explicit-function-return-type -- Electron integration runner. */
/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS Electron main entry. */
const { app, BrowserWindow } = require('electron')
const assert = require('node:assert/strict')
const { mkdtempSync, mkdirSync, readFileSync, writeFileSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join, resolve } = require('node:path')
const Module = require('node:module')
const rendererDataBootstrap = require('./helpers/renderer-data.cjs')

// Exercise the built application and its real IPC/database in an isolated profile.
const profile = mkdtempSync(join(tmpdir(), 'guil-preferences-ui-'))
app.setPath('userData', profile)
app.setAppPath(resolve('.'))
BrowserWindow.prototype.show = function () {
  /* Keep the test window hidden. */
}
// Offscreen rendering keeps captures current while the window stays hidden.
const mainPath = resolve('out/main/index.js')
const main = new Module(mainPath, module)
main.filename = mainPath
main.paths = module.paths
main._compile(
  readFileSync(mainPath, 'utf8').replace(
    'webPreferences: {',
    'webPreferences: { offscreen: true, backgroundThrottling: false,'
  ),
  mainPath
)

const delay = (ms) => new Promise((done) => setTimeout(done, ms))
let window
const evaluate = async (code) => {
  if (code.includes('__testData')) {
    await window.webContents.executeJavaScript(`if (!window.__testData) ${rendererDataBootstrap()}`)
    await window.webContents.executeJavaScript(
      `window.__testData.profiles.selected().then(profile => window.__testClient.setProfileContext(profile?.id ?? null))`
    )
  }
  return window.webContents.executeJavaScript(code, true).catch((error) => {
    throw new Error(`Renderer script failed: ${code}\n${error.message}`)
  })
}
async function waitFor(code) {
  for (let index = 0; index < 100; index++) {
    if (await evaluate(code)) return
    await delay(100)
  }
  throw new Error(`Timed out: ${code}`)
}
async function clickText(text) {
  await waitFor(
    `!![...document.querySelectorAll('button')].find(item => item.textContent.trim() === ${JSON.stringify(text)} && !item.disabled)`
  )
  await evaluate(`(() => {
    const button = [...document.querySelectorAll('button')].find((item) => item.textContent.trim() === ${JSON.stringify(text)});
    if (!button) throw new Error('Button missing: ' + ${JSON.stringify(text)});
    button.click();
  })()`)
  await delay(150)
}
async function select(label, option) {
  await evaluate(`document.querySelector('button[aria-label=${JSON.stringify(label)}]').click()`)
  await evaluate(
    `[...document.querySelectorAll('button[role="option"]')].find((item) => item.textContent.trim() === ${JSON.stringify(option)}).click()`
  )
  await delay(150)
  await waitFor(`!document.querySelector('fieldset[aria-busy="true"]')`)
}
async function screenshot(name) {
  const directory = resolve('tests/artifacts')
  mkdirSync(directory, { recursive: true })
  const image = await window.webContents.capturePage()
  writeFileSync(join(directory, `${name}.png`), image.toPNG())
}

app.whenReady().then(async () => {
  try {
    for (let index = 0; index < 100 && !window; index++) {
      window = BrowserWindow.getAllWindows()[0]
      if (!window) await delay(100)
    }
    window.setSize(1440, 1000)
    window.webContents.setBackgroundThrottling(false)
    window.webContents.debugger.attach('1.3')
    await window.webContents.debugger.sendCommand('Emulation.setFocusEmulationEnabled', {
      enabled: true
    })
    window.webContents.on('console-message', (event) => console.log(event.message))
    await waitFor(`!!document.querySelector('.profile-add')`)
    await screenshot('profiles-empty')
    await clickText('Adicionar perfil')
    await waitFor(
      `document.querySelectorAll('.profile-avatar-option img').length === 6 && [...document.querySelectorAll('.profile-avatar-option img')].every(img => img.complete && img.naturalWidth > 0)`
    )
    await evaluate(`document.querySelector('.profile-avatar-option').click()`)
    assert.equal(
      await evaluate(
        `document.querySelector('.profile-avatar-option').getAttribute('aria-pressed')`
      ),
      'true'
    )
    await screenshot('profile-default-avatars')
    await evaluate(`(() => {
      const input = document.querySelector('#profile-name');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'Meu perfil');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    })()`)
    await clickText('Salvar perfil')
    await waitFor(`!document.querySelector('[role="dialog"]')`)
    await screenshot('profiles-selection')
    await evaluate(`document.querySelector('.profile-choice').click()`)
    await waitFor(`!!document.querySelector('.primary-nav')`)
    await evaluate(`(async () => {
      const task = await window.__testData.tasks.create({ title: 'Validar personalização' });
      await window.__testData.tasks.update(task.id, { title: task.title, priority: 'Alta', startAt: new Date().toISOString(), dueAt: new Date(Date.now() + 86400000).toISOString() });
    })()`)
    await clickText('Configurações')
    await clickText('Claro')
    await waitFor(`document.documentElement.dataset.theme === 'light'`)
    await select('Densidade visual', 'Compacta')
    await select('Visualização inicial', 'Kanban')
    await clickText('Reduzir animações')
    await waitFor(`document.documentElement.dataset.reduceMotion === 'true'`)
    // Controlled React input: call the native setter and dispatch the input event.
    await evaluate(`(() => {
      const input = document.querySelector('input[aria-label="Nome da prioridade de nível 2"]');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'Importante');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    })()`)
    await clickText('Salvar prioridades')
    await waitFor(
      `!![...document.querySelectorAll('[role="status"]')].find((item) => item.textContent.includes('Prioridades salvas.'))`
    )
    await screenshot('settings-light')
    const tasksBefore = await evaluate('window.__testData.tasks.list()')
    assert.equal(await evaluate("'backup' in window.api || 'ai' in window.api"), false)
    for (const label of ['Exportar backup', 'Importar backup', 'Ativar assistente GuiL']) {
      await clickText(label)
      await waitFor(`(() => {
        const button = [...document.querySelectorAll('button')].find(item => item.textContent.trim() === ${JSON.stringify(label)});
        return button.closest('section').querySelector('[role=status]')?.textContent === 'Funcionalidade indisponível';
      })()`)
      assert.equal(await evaluate("!!document.querySelector('[role=dialog]')"), false)
    }
    await clickText('Assistente GuiL')
    await waitFor(
      `document.querySelector('main [role=status]')?.textContent === 'Funcionalidade indisponível'`
    )
    assert.equal(await evaluate("!!document.querySelector('textarea')"), false)
    assert.deepEqual(await evaluate('window.__testData.tasks.list()'), tasksBefore)
    if (process.argv.includes('--legacy-features-only')) {
      console.log(
        'PASS: unavailable feature notices, removed preload APIs and preserved tasks in real Electron.'
      )
      app.exit(0)
      return
    }
    await clickText('Configurações')
    // Verify visible keyboard focus on a shared control.
    await evaluate(`document.querySelector('button[role="switch"]').focus()`)
    await window.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Tab' })
    await window.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Tab' })
    assert.equal(await evaluate(`document.activeElement.matches(':focus-visible')`), true)
    for (const view of ['Tarefas', 'Tabela', 'Kanban', 'Gantt']) {
      await clickText(view)
      await waitFor(`document.body.textContent.includes('Importante')`)
      assert.equal(await evaluate(`document.documentElement.dataset.theme`), 'light')
      assert.equal(await evaluate(`document.documentElement.dataset.density`), 'compact')
      await screenshot(`${view === 'Tarefas' ? 'list' : view.toLowerCase()}-light`)
    }
    await clickText('Configurações')
    await clickText('Escuro')
    await waitFor(`document.documentElement.dataset.theme === 'dark'`)
    await screenshot('settings-dark')
    for (const view of ['Tarefas', 'Tabela', 'Kanban', 'Gantt']) {
      await clickText(view)
      await waitFor(`document.body.textContent.includes('Importante')`)
      await screenshot(`${view === 'Tarefas' ? 'list' : view.toLowerCase()}-dark`)
    }
    await evaluate(`location.reload()`)
    await waitFor(
      `!!document.querySelector('.primary-nav') && document.body.textContent.includes('Importante')`
    )
    assert.equal(
      await evaluate(
        `window.__testData.storage.get('app.preferences').then(value => value.initialView)`
      ),
      'gantt'
    )
    assert.equal(await evaluate(`document.documentElement.dataset.theme`), 'dark')
    assert.equal(await evaluate(`document.documentElement.dataset.density`), 'compact')
    assert.equal(await evaluate(`document.documentElement.dataset.reduceMotion`), 'true')
    await waitFor(`document.body.textContent.includes('Importante')`)
    // Switching selects a fresh database and loads that profile's own preferences.
    await evaluate(`document.querySelector('button[aria-label="Trocar perfil"]').click()`)
    await waitFor(`!!document.querySelector('.profile-add')`)
    await clickText('Adicionar perfil')
    await evaluate(`(() => {
      const input = document.querySelector('#profile-name');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'Outro perfil');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    })()`)
    await clickText('Salvar perfil')
    await waitFor(`document.querySelectorAll('.profile-choice').length === 3`)
    await clickText('Gerenciar perfis')
    await evaluate(`document.querySelectorAll('.profile-choice')[1].click()`)
    await waitFor(`!!document.querySelector('#profile-name')`)
    await evaluate(`(() => {
      const input = document.querySelector('#profile-name');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'Estudos');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    })()`)
    await clickText('Salvar perfil')
    await waitFor(`!document.querySelector('[role="dialog"]')`)
    await clickText('Concluir')
    window.setSize(500, 700)
    await delay(300)
    await screenshot('profiles-small')
    assert.equal(await evaluate(`document.documentElement.scrollWidth <= innerWidth`), true)
    await evaluate(`document.querySelectorAll('.profile-choice')[1].click()`)
    await waitFor(`!!document.querySelector('.primary-nav')`)
    assert.equal(await evaluate(`window.__testData.tasks.list().then(tasks => tasks.length)`), 0)
    assert.equal(await evaluate(`document.documentElement.dataset.theme`), 'dark')
    assert.equal(await evaluate(`document.documentElement.dataset.density`), 'comfortable')
    await evaluate(`document.querySelector('button[aria-label="Trocar perfil"]').click()`)
    await waitFor(`!!document.querySelector('.profile-add')`)
    await clickText('Gerenciar perfis')
    await evaluate(`document.querySelectorAll('.profile-choice')[1].click()`)
    await clickText('Excluir perfil')
    await screenshot('profile-delete-confirmation')
    await clickText('Cancelar')
    assert.equal(await evaluate(`window.__testData.profiles.list().then(items => items.length)`), 2)
    await clickText('Excluir perfil')
    await clickText('Excluir definitivamente')
    await waitFor(
      `document.querySelectorAll('.profile-choice').length === 2 && !document.querySelector('[role="dialog"]')`
    )
    assert.equal(
      await evaluate(`window.__testData.profiles.list().then(items => items[0].name)`),
      'Meu perfil'
    )
    await clickText('Gerenciar perfis')
    await evaluate(`document.querySelector('.profile-choice').click()`)
    await waitFor(`document.querySelector('.profile-avatar-option[aria-pressed="true"]') !== null`)
    await clickText('Excluir perfil')
    await clickText('Excluir definitivamente')
    await waitFor(
      `document.querySelectorAll('.profile-choice').length === 1 && !document.querySelector('[role="dialog"]')`
    )
    assert.equal(await evaluate(`window.__testData.profiles.list().then(items => items.length)`), 0)
    console.log(
      'PASS: real Electron profiles, isolated data, settings, unavailable feature notices, all views, themes, focus, small window and reload.'
    )
    console.log(`Isolated profile: ${profile}`)
    app.exit(0)
  } catch (error) {
    console.error(error)
    if (window) await screenshot('failure')
    app.exit(1)
  }
})
