/* eslint-disable @typescript-eslint/explicit-function-return-type -- Electron integration runner. */
/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS Electron main entry. */
const { app, BrowserWindow } = require('electron')
const assert = require('node:assert/strict')
const { mkdtempSync, mkdirSync, readFileSync, writeFileSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join, resolve } = require('node:path')
const Module = require('node:module')

// Exercise the built application and its real IPC/database in an isolated profile.
const profile = mkdtempSync(join(tmpdir(), 'guil-preferences-ui-'))
app.setPath('userData', profile)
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
const evaluate = (code) =>
  window.webContents.executeJavaScript(code, true).catch((error) => {
    throw new Error(`Renderer script failed: ${code}\n${error.message}`)
  })
async function waitFor(code) {
  for (let index = 0; index < 100; index++) {
    if (await evaluate(code)) return
    await delay(100)
  }
  throw new Error(`Timed out: ${code}`)
}
async function clickText(text) {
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
    await waitFor(`!!document.querySelector('.primary-nav')`)
    await evaluate(`(async () => {
      const task = await window.api.tasks.create({ title: 'Validar personalização' });
      await window.api.tasks.update(task.id, { title: task.title, priority: 'Alta' });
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
      `document.querySelector('.nav-item[aria-current="page"]')?.textContent.trim() === 'Kanban'`
    )
    assert.equal(await evaluate(`document.documentElement.dataset.theme`), 'dark')
    assert.equal(await evaluate(`document.documentElement.dataset.density`), 'compact')
    assert.equal(await evaluate(`document.documentElement.dataset.reduceMotion`), 'true')
    await waitFor(`document.body.textContent.includes('Importante')`)
    console.log(
      'PASS: real Electron settings, IPC persistence, priority labels in all views, both themes, keyboard focus and reload.'
    )
    console.log(`Isolated profile: ${profile}`)
    app.exit(0)
  } catch (error) {
    console.error(error)
    if (window) await screenshot('failure')
    app.exit(1)
  }
})
