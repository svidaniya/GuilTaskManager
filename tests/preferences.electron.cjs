/* eslint-disable @typescript-eslint/explicit-function-return-type -- Electron integration runner. */
/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS Electron main entry. */
const { app, BrowserWindow, clipboard } = require('electron')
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
    assert.equal(await evaluate(`document.body.textContent.includes('Sincronização')`), true)
    await waitFor(`(() => {
      const button = [...document.querySelectorAll('button')].find(item => item.textContent.trim() === 'Cadastrar token');
      return Boolean(button && !button.disabled);
    })()`)
    await waitFor(
      `document.querySelector('.ui-status-pill')?.textContent.trim() === 'Não sincronizado'`
    )
    for (const label of ['Estado', 'Token de acesso', 'Servidor Sync']) {
      assert.equal(
        await evaluate(`document.body.textContent.includes(${JSON.stringify(label)})`),
        true
      )
    }
    await waitFor(
      `Boolean(document.querySelector('button[aria-label="Atualizar status"]:not(:disabled)'))`
    )
    await evaluate(`document.querySelector('button[aria-label="Editar Servidor Sync"]').click()`)
    await waitFor(`!!document.querySelector('#sync-api-url')`)
    assert.equal(await evaluate(`document.querySelector('#sync-api-url').type`), 'url')
    assert.equal(
      await evaluate(`document.querySelector('#sync-api-url').value`),
      'http://127.0.0.1:8000'
    )
    await clickText('Cancelar')
    await waitFor(`!document.querySelector('[role="dialog"]')`)
    // Keep the clipboard integration real while supplying a disposable sync token.
    const previousClipboard = await clipboard.readText()
    try {
      await evaluate(`(() => {
        window.__syncOriginalFetch = window.fetch;
        window.fetch = async (...args) => {
          const url = new URL(args[0] instanceof Request ? args[0].url : args[0], location.href);
          if (url.pathname.endsWith('/sync/status')) {
            const response = await window.__syncOriginalFetch(...args);
            const body = await response.json();
            body.data.hasToken = true;
            return new Response(JSON.stringify(body), { status: response.status });
          }
          if (url.pathname.endsWith('/sync/token') && (!args[1]?.method || args[1].method === 'GET')) {
            return new Response(JSON.stringify({ data: { token: 'guil-test-clipboard-token' } }));
          }
          return window.__syncOriginalFetch(...args);
        };
        document.querySelector('button[aria-label="Atualizar status"]').click();
      })()`)
      await waitFor(`!!document.querySelector('button[aria-label="Copiar token"]:not(:disabled)')`)
      for (const revealed of [false, true]) {
        if (revealed) {
          await evaluate(`document.querySelector('button[aria-label="Mostrar token"]').click()`)
          await waitFor(
            `!!document.querySelector('button[aria-label="Ocultar token"]:not(:disabled)')`
          )
        }
        await clipboard.writeText('before-copy')
        await evaluate(`document.querySelector('button[aria-label="Copiar token"]').click()`)
        await waitFor(
          `[...document.querySelectorAll('[role="status"]')].some(item => item.textContent === 'Token copiado.')`
        )
        assert.equal(await clipboard.readText(), 'guil-test-clipboard-token')
        assert.equal(
          await evaluate(`document.querySelector('input[aria-label="Token de acesso"]').value`),
          revealed ? 'guil-test-clipboard-token' : '•'.repeat(28)
        )
      }
    } finally {
      await clipboard.writeText(previousClipboard)
      await evaluate(`window.fetch = window.__syncOriginalFetch; delete window.__syncOriginalFetch`)
    }
    await evaluate(`document.querySelector('button[aria-label="Atualizar status"]').click()`)
    await waitFor(`!document.querySelector('button[aria-label="Copiar token"]')`)
    await clickText('Acoplar token')
    await waitFor(`!!document.querySelector('#sync-attach-token')`)
    assert.equal(await evaluate(`document.querySelector('#sync-attach-token').type`), 'password')
    await clickText('Cancelar')
    await waitFor(`!document.querySelector('[role="dialog"]')`)
    await evaluate(
      `document.querySelector('.sync-state-block')?.scrollIntoView({ block: 'start' })`
    )
    await delay(300)
    await screenshot('settings-sync')
    const tasksBefore = await evaluate('window.__testData.tasks.list()')
    assert.equal(await evaluate("'backup' in window.api || 'ai' in window.api"), false)
    for (const label of ['Exportar backup', 'Importar backup']) {
      assert.equal(
        await evaluate(`(() => {
          const button = [...document.querySelectorAll('button')].find(item => item.textContent.trim() === ${JSON.stringify(label)});
          return Boolean(button && !button.disabled);
        })()`),
        true
      )
    }
    // Run the real export handler without opening the native save dialog.
    await evaluate(`(() => {
      window.__downloads = [];
      HTMLAnchorElement.prototype.click = function () {
        window.__downloads.push({ name: this.download, href: this.href });
      };
    })()`)
    await clickText('Exportar backup')
    await waitFor(`window.__downloads.length === 1`)
    assert.equal(
      await evaluate(
        `window.__downloads[0].name.startsWith('guil-perfil-') && window.__downloads[0].name.endsWith('.json')`
      ),
      true
    )
    await waitFor(
      `[...document.querySelectorAll('[role=status]')].some(item => item.textContent.startsWith('Backup exportado'))`
    )
    await evaluate(`delete HTMLAnchorElement.prototype.click`)
    // Import only opens the confirmation first; cancel keeps the data untouched.
    await clickText('Importar backup')
    await waitFor(`!!document.querySelector('[role=dialog]')`)
    assert.equal(
      await evaluate(
        `document.querySelector('[role=dialog]').textContent.includes('Importar backup?')`
      ),
      true
    )
    await evaluate(`(() => {
      const button = [...document.querySelector('[role=dialog]').querySelectorAll('button')].find(item => item.textContent.trim() === 'Cancelar');
      if (!button) throw new Error('Cancel button missing');
      button.click();
    })()`)
    await waitFor(`!document.querySelector('[role=dialog]')`)
    await clickText('Ativar assistente GuiL')
    await waitFor(
      `[...document.querySelectorAll('[role=status]')].some(item => item.textContent === 'Funcionalidade indisponível')`
    )
    assert.equal(await evaluate("!!document.querySelector('textarea')"), false)
    assert.deepEqual(await evaluate('window.__testData.tasks.list()'), tasksBefore)
    if (process.argv.includes('--legacy-features-only')) {
      console.log(
        'PASS: working backup buttons, unavailable assistant, removed preload APIs and preserved tasks in real Electron.'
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
      'PASS: real Electron profiles, isolated data, settings, backup buttons, assistant notice, all views, themes, focus, small window and reload.'
    )
    console.log(`Isolated profile: ${profile}`)
    app.exit(0)
  } catch (error) {
    console.error(error)
    mkdirSync(resolve('tests/artifacts'), { recursive: true })
    writeFileSync(
      resolve('tests/artifacts/failure.log'),
      error instanceof Error ? (error.stack ?? error.message) : String(error)
    )
    if (window) await screenshot('failure')
    app.exit(1)
  }
})
