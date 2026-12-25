import { workspaceMusicDirectory, workspaceBackgroundDirectory } from '../config/media'
import {
  WORKSPACE_AUDIO_MIME_TYPES,
  WORKSPACE_BACKGROUND_MIME_TYPES,
  WORKSPACE_AUDIO_EXTENSIONS,
  WORKSPACE_MUSIC_FILENAME_PATTERN,
  WORKSPACE_BACKGROUND_FILENAME_PATTERN,
  WORKSPACE_BACKGROUND_DATA_URL_PATTERN,
  MAX_WORKSPACE_AUDIO_SIZE_MB,
  MAX_WORKSPACE_AUDIO_SIZE_BYTES
} from '../shared/media'
import { readApiConfig } from '../config/api'
import { startServer, type LocalApi } from '../server'
import { notify, setNotificationSender } from '../services/notifications'
import { setActivityListener as setBackupActivityListener } from '../services/autoBackup.service'
import { setActivityListener as setSyncActivityListener } from '../services/sync.service'
import { setSafeStorage } from '../services/syncToken.service'
import { validateNotificationOptions, type NotificationOptions } from '../shared/notifications'
import {
  app,
  shell,
  BrowserWindow,
  ipcMain,
  clipboard,
  dialog,
  session,
  Notification,
  nativeImage,
  Tray,
  Menu,
  protocol,
  safeStorage,
  type OpenDialogOptions
} from 'electron'
import AutoLaunch from 'auto-launch'
import { copyFile, mkdir, readFile, writeFile, stat, unlink } from 'node:fs/promises'
import { basename, extname, join } from 'path'
import { randomUUID } from 'node:crypto'
import { MAX_WORKSPACE_BACKGROUND_IMAGE_SIZE_MB } from '../shared/preferences'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import { isLanguage, setLanguage, tr } from '../shared/i18n'

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'guil-music',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true
    }
  },
  {
    scheme: 'guil-background',
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true }
  }
])

let mainWindow: BrowserWindow | null = null
const activeNotifications = new Set<Notification>()
let tray: Tray | null = null
let isQuitting = false
let linuxAutoLauncher: AutoLaunch | null = null
const hasSingleInstanceLock = app.requestSingleInstanceLock()
const icon = join(__dirname, '../../resources/icon.ico')

setNotificationSender((options) => {
  if (!mainWindow || mainWindow.isDestroyed()) {
    throw new Error(tr('index.aJanelaDaAplicacaoNao'))
  }
  mainWindow.webContents.send('notifications:requested', options)
})

setBackupActivityListener((active) => {
  if (mainWindow && !mainWindow.isDestroyed())
    mainWindow.webContents.send('app:backup-activity', active)
})

setSyncActivityListener((active) => {
  if (mainWindow && !mainWindow.isDestroyed())
    mainWindow.webContents.send('app:sync-activity', active)
})

if (!hasSingleInstanceLock) {
  app.quit()
} else {
  app.on('second-instance', () => showMainWindow())
}

function getLinuxAutoLauncher(): AutoLaunch {
  if (!linuxAutoLauncher) {
    linuxAutoLauncher = new AutoLaunch({
      name: app.getName(),
      path: app.getPath('exe'),
      isHidden: false
    })
  }
  return linuxAutoLauncher
}

async function getStartOnLogin(): Promise<{ enabled: boolean; canChange: boolean }> {
  const enabled =
    process.platform === 'linux'
      ? await getLinuxAutoLauncher().isEnabled()
      : app.getLoginItemSettings().openAtLogin
  return { enabled, canChange: app.isPackaged }
}

async function setStartOnLogin(enabled: boolean): Promise<boolean> {
  if (!app.isPackaged) throw new Error(tr('index.aInicializacaoAutomaticaSoPode'))

  if (process.platform === 'linux') {
    const launcher = getLinuxAutoLauncher()
    if (enabled) await launcher.enable()
    else await launcher.disable()
    const actualState = await launcher.isEnabled()
    if (actualState !== enabled) throw new Error(tr('index.oSistemaNaoConfirmouA'))
    return actualState
  }

  app.setLoginItemSettings({
    openAtLogin: enabled,
    path: app.getPath('exe')
  })
  const actualState = app.getLoginItemSettings().openAtLogin
  if (actualState !== enabled) throw new Error(tr('index.oSistemaNaoConfirmouA'))
  return actualState
}

function registerStartupHandlers(): void {
  ipcMain.handle('app:language:set', (_event, value: unknown) => {
    if (!isLanguage(value)) return
    setLanguage(value)
    updateTrayMenu()
  })
  ipcMain.handle('app:login-item:get', async () => getStartOnLogin())
  ipcMain.handle('app:login-item:set', async (_event, enabled: unknown) => {
    if (typeof enabled !== 'boolean') throw new Error(tr('index.oEstadoDeInicializacaoE'))
    return setStartOnLogin(enabled)
  })
}

function registerNotificationHandlers(): void {
  ipcMain.handle('notifications:is-minimized', () =>
    Boolean(
      mainWindow &&
      !mainWindow.isDestroyed() &&
      (mainWindow.isMinimized() || !mainWindow.isVisible())
    )
  )
  ipcMain.handle('notifications:show', (_event, options: NotificationOptions): Promise<void> => {
    validateNotificationOptions(options)
    return showNativeNotification(options)
  })
}

function showNativeNotification({
  title,
  description,
  icon: customIcon,
  target
}: NotificationOptions): Promise<void> {
  if (!Notification.isSupported())
    return Promise.reject(new Error(tr('index.notificacoesDaAreaDeTrabalho')))
  return new Promise((resolve, reject) => {
    const notification = new Notification({
      title,
      body: description,
      silent: true,
      icon: customIcon?.startsWith('data:image/')
        ? nativeImage.createFromDataURL(customIcon)
        : (customIcon ?? icon)
    })
    activeNotifications.add(notification)
    notification.once('close', () => activeNotifications.delete(notification))
    notification.once('click', () => {
      showMainWindow()
      if (target && mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('notifications:navigate', target)
      }
    })
    const timeout = setTimeout(() => reject(new Error(tr('index.oSistemaNaoConfirmouA2'))), 5000)
    notification.once('show', () => {
      clearTimeout(timeout)
      resolve()
    })
    notification.once('failed', (_event, error) => {
      activeNotifications.delete(notification)
      clearTimeout(timeout)
      reject(new Error(error))
    })
    try {
      notification.show()
    } catch (error) {
      activeNotifications.delete(notification)
      clearTimeout(timeout)
      reject(error)
    }
  })
}

function notifyRoutineExecutions(
  executions: import('../services/taskRoutine.service').RoutineNotice[]
): void {
  if (
    executions.some((execution) => execution.taskTitles.length > 0) &&
    mainWindow &&
    !mainWindow.isDestroyed()
  ) {
    mainWindow.webContents.send('app:routine-tasks-created')
  }
  for (const execution of executions) {
    if (!execution.taskTitles.length) continue
    const visibleTitles = execution.taskTitles.slice(0, 3).map((title) => `• ${title}`)
    const remainingCount = execution.taskTitles.length - visibleTitles.length
    if (remainingCount > 0) {
      visibleTitles.push(
        `+ ${remainingCount} ${remainingCount === 1 ? tr('index.outraTarefa') : tr('index.outrasTarefas')}`
      )
    }
    const title =
      execution.taskTitles.length === 1
        ? tr('index.novaTarefaCriadaPelaRotina')
        : tr('index.novasTarefasCriadasPelaRotina')
    const body = [
      tr('index.rotina', { routineName: execution.routineName }),
      ...visibleTitles
    ].join('\n')
    void notify({ title, description: body }).catch((error: unknown) => {
      console.error('Falha ao encaminhar notificação da rotina:', error)
    })
  }
}

function registerMediaProtocols(): void {
  protocol.handle('guil-music', async (request) => {
    try {
      const url = new URL(request.url)
      const filename = decodeURIComponent(url.pathname.replace(/^\/+/, ''))
      if (
        url.hostname !== 'workspace' ||
        basename(filename) !== filename ||
        !WORKSPACE_MUSIC_FILENAME_PATTERN.test(filename)
      )
        return new Response('Not found', { status: 404 })

      const filePath = join(workspaceMusicDirectory(app.getPath('userData')), filename)
      const data = await readFile(filePath)
      const extension = extname(filename).slice(1).toLowerCase()
      return new Response(new Uint8Array(data), {
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Content-Type': WORKSPACE_AUDIO_MIME_TYPES[extension] ?? 'application/octet-stream'
        }
      })
    } catch {
      return new Response('Not found', { status: 404 })
    }
  })

  protocol.handle('guil-background', async (request) => {
    try {
      const url = new URL(request.url)
      const filename = decodeURIComponent(url.pathname.replace(/^\/+/, ''))
      if (
        url.hostname !== 'workspace' ||
        basename(filename) !== filename ||
        !WORKSPACE_BACKGROUND_FILENAME_PATTERN.test(filename)
      )
        return new Response('Not found', { status: 404 })

      const filePath = join(workspaceBackgroundDirectory(app.getPath('userData')), filename)
      const data = await readFile(filePath)
      const extension = extname(filename).slice(1).toLowerCase()
      const contentType = WORKSPACE_BACKGROUND_MIME_TYPES[extension]
      return new Response(new Uint8Array(data), {
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Cache-Control': 'public, max-age=31536000, immutable',
          'Content-Type': contentType
        }
      })
    } catch {
      return new Response('Not found', { status: 404 })
    }
  })
}

function registerMediaHandlers(): void {
  ipcMain.handle(
    'app:workspace-background:import',
    async (_event, dataUrl: unknown, imageName: unknown) => {
      try {
        if (typeof dataUrl !== 'string' || typeof imageName !== 'string')
          throw new Error(tr('index.osDadosDaImagemSao'))
        const match = WORKSPACE_BACKGROUND_DATA_URL_PATTERN.exec(dataUrl)
        if (!match) throw new Error(tr('index.formatoDeImagemNaoSuportado'))
        const mimeType = match[1].toLowerCase()
        const base64 = match[2]
        const extension = Object.keys(WORKSPACE_BACKGROUND_MIME_TYPES).find(
          (extension) => WORKSPACE_BACKGROUND_MIME_TYPES[extension] === mimeType
        )!
        const buffer = Buffer.from(base64, 'base64')
        if (buffer.byteLength > MAX_WORKSPACE_BACKGROUND_IMAGE_SIZE_MB * 1024 * 1024)
          throw new Error(tr('index.aImagemDeveTerNo', { MAX_WORKSPACE_BACKGROUND_IMAGE_SIZE_MB }))
        const name = basename(imageName.trim()).slice(0, 255)
        if (!name) throw new Error(tr('index.oNomeDaImagemE'))

        const isPng =
          mimeType === 'image/png' &&
          buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
        const isJpeg =
          mimeType === 'image/jpeg' &&
          buffer[0] === 0xff &&
          buffer[1] === 0xd8 &&
          buffer[2] === 0xff
        const isWebp =
          mimeType === 'image/webp' &&
          buffer.toString('ascii', 0, 4) === 'RIFF' &&
          buffer.toString('ascii', 8, 12) === 'WEBP'
        if (!isPng && !isJpeg && !isWebp) throw new Error(tr('index.oConteudoDoArquivoNao'))

        const directory = workspaceBackgroundDirectory(app.getPath('userData'))
        await mkdir(directory, { recursive: true })
        const filename = `${randomUUID()}.${extension}`
        await writeFile(join(directory, filename), buffer)
        return {
          ok: true,
          value: {
            source: `guil-background://workspace/${filename}`,
            name,
            sizeBytes: buffer.byteLength
          }
        }
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : tr('index.naoFoiPossivelImportarA')
        }
      }
    }
  )
  ipcMain.handle('app:workspace-background:delete', async (_event, imageUrl: unknown) => {
    try {
      if (typeof imageUrl !== 'string') throw new Error(tr('index.oEnderecoDaImagemE'))
      const url = new URL(imageUrl)
      const filename = decodeURIComponent(url.pathname.replace(/^\/+/, ''))
      if (
        url.protocol !== 'guil-background:' ||
        url.hostname !== 'workspace' ||
        basename(filename) !== filename ||
        !WORKSPACE_BACKGROUND_FILENAME_PATTERN.test(filename)
      )
        throw new Error(tr('index.oEnderecoDaImagemE'))
      const filePath = join(workspaceBackgroundDirectory(app.getPath('userData')), filename)
      await unlink(filePath)
      return { ok: true, value: true }
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'ENOENT')
        return { ok: true, value: false }
      return {
        ok: false,
        error: error instanceof Error ? error.message : tr('index.naoFoiPossivelExcluirA')
      }
    }
  })
  ipcMain.handle('app:workspace-music:import', async () => {
    try {
      const options: OpenDialogOptions = {
        title: tr('index.importarMusicaDeFundoDo'),
        properties: ['openFile'],
        filters: [{ name: tr('index.arquivosDeAudio'), extensions: WORKSPACE_AUDIO_EXTENSIONS }]
      }
      const result =
        mainWindow && !mainWindow.isDestroyed()
          ? await dialog.showOpenDialog(mainWindow, options)
          : await dialog.showOpenDialog(options)
      if (result.canceled || !result.filePaths[0]) return { ok: true, value: null }

      const sourcePath = result.filePaths[0]
      const extension = extname(sourcePath).slice(1).toLowerCase()
      if (!WORKSPACE_AUDIO_EXTENSIONS.includes(extension))
        throw new Error(tr('index.formatoDeAudioNaoSuportado'))
      if ((await stat(sourcePath)).size > MAX_WORKSPACE_AUDIO_SIZE_BYTES)
        throw new Error(tr('index.oArquivoDeAudioDeve', { MAX_WORKSPACE_AUDIO_SIZE_MB }))

      const musicDirectory = workspaceMusicDirectory(app.getPath('userData'))
      await mkdir(musicDirectory, { recursive: true })
      const destinationPath = join(musicDirectory, `${randomUUID()}.${extension}`)
      await copyFile(sourcePath, destinationPath)
      return {
        ok: true,
        value: {
          url: `guil-music://workspace/${basename(destinationPath)}`,
          name: basename(sourcePath)
        }
      }
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : tr('index.naoFoiPossivelImportarA2')
      }
    }
  })
}

function registerBackupHandlers(): void {
  ipcMain.handle('app:backup-directory:pick', async () => {
    const options: OpenDialogOptions = {
      title: tr('index.escolherPastaDosBackupsAutomaticos'),
      properties: ['openDirectory', 'createDirectory']
    }
    const result =
      mainWindow && !mainWindow.isDestroyed()
        ? await dialog.showOpenDialog(mainWindow, options)
        : await dialog.showOpenDialog(options)
    return result.canceled ? null : (result.filePaths[0] ?? null)
  })
}

function registerWindowHandlers(): void {
  ipcMain.on('window:minimize', () => mainWindow?.minimize())
  ipcMain.on('window:toggle-maximize', () => {
    if (mainWindow?.isMaximized()) mainWindow.unmaximize()
    else mainWindow?.maximize()
  })
  // close() mantém o comportamento atual de esconder na bandeja no Windows.
  ipcMain.on('window:close', () => mainWindow?.close())
  ipcMain.handle('window:is-maximized', () => mainWindow?.isMaximized() ?? false)
}

function createWindow(): void {
  // Create the browser window.
  const window = new BrowserWindow({
    width: 900,
    height: 670,
    minWidth: 500,
    minHeight: 500,
    show: false,
    autoHideMenuBar: true,
    // No Windows a barra de título é desenhada pelo renderer (TitleBar.tsx).
    ...(process.platform === 'win32' ? { titleBarStyle: 'hidden' as const } : {}),
    icon: icon,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      devTools: !app.isPackaged,
      backgroundThrottling: process.platform !== 'win32'
    }
  })

  mainWindow = window

  const notifyVisibility = (visible: boolean): void => {
    if (!window.isDestroyed()) window.webContents.send('app:window-visibility', visible)
  }
  window.on('hide', () => notifyVisibility(false))
  window.on('show', () => notifyVisibility(true))
  window.on('minimize', () => notifyVisibility(false))
  window.on('restore', () => notifyVisibility(true))
  window.on('blur', () => notifyVisibility(false))
  window.on('focus', () => notifyVisibility(true))

  const notifyMaximized = (): void => {
    if (!window.isDestroyed()) window.webContents.send('window:maximized', window.isMaximized())
  }
  window.on('maximize', notifyMaximized)
  window.on('unmaximize', notifyMaximized)

  if (process.platform === 'win32') {
    window.on('close', (event) => {
      if (!isQuitting) {
        event.preventDefault()
        window.hide()
      }
    })
  }

  window.on('resize', () => {
    const [width, height] = window.getSize()
    console.log(`Janela redimensionada para: ${width}x${height}`)
  })

  window.on('ready-to-show', () => {
    window.show()
  })

  window.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  // HMR for renderer base on electron-vite cli.
  // Load the remote URL for development or the local html file for production.
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    window.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    window.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

function showMainWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow()
    return
  }
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.show()
  mainWindow.focus()
}

// Refeito quando a janela informa o idioma.
function updateTrayMenu(): void {
  if (!tray) return
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: tr('index.abrirGuil'), click: showMainWindow },
      { type: 'separator' },
      {
        label: tr('index.sair'),
        click: () => {
          app.quit()
        }
      }
    ])
  )
}

function createTray(): void {
  if (process.platform !== 'win32' || tray) return

  tray = new Tray(icon)
  tray.setToolTip('GuiL')
  updateTrayMenu()
  tray.on('click', showMainWindow)
}

// This method will be called when Electron has finished
// initialization and is ready to create browser windows.
// Some APIs can only be used after this event occurs.
let localApi: LocalApi | undefined
let apiClosed = false

app
  .whenReady()
  .then(async () => {
    if (!hasSingleInstanceLock) return

    setSafeStorage({
      isAvailable: () => safeStorage.isEncryptionAvailable(),
      encrypt: (text) => safeStorage.encryptString(text),
      decrypt: (encrypted) => safeStorage.decryptString(encrypted)
    })

    const apiConfig = readApiConfig({
      isPackaged: app.isPackaged,
      userDataPath: app.getPath('userData'),
      appPath: app.getAppPath(),
      rendererUrl: is.dev ? process.env.ELECTRON_RENDERER_URL : undefined
    })
    localApi = await startServer(apiConfig, notifyRoutineExecutions)
    console.log(`API local: ${localApi.baseUrl} (${apiConfig.environment})`)
    ipcMain.handle('api:base-url', () => localApi!.baseUrl)

    registerMediaProtocols()

    // Development notifications use Electron's executable identity on Windows.
    electronApp.setAppUserModelId(is.dev ? process.execPath : 'com.guil.desktop')
    // O player do YouTube recusa páginas sem origem HTTP (file://). A API dele pede que
    // aplicativos de desktop se identifiquem pelo appId no Referer.
    session.defaultSession.webRequest.onBeforeSendHeaders(
      { urls: ['https://www.youtube-nocookie.com/*'] },
      (details, callback) => {
        callback({
          requestHeaders: { ...details.requestHeaders, Referer: 'https://com.guil.desktop' }
        })
      }
    )
    session.defaultSession.setPermissionRequestHandler(
      (webContents, permission, callback, details) => {
        const requestingUrl = (() => {
          try {
            return new URL(details.requestingUrl)
          } catch {
            return null
          }
        })()
        if (!requestingUrl) {
          callback(false)
          return
        }
        // Tela cheia do vídeo incorporado no mural.
        if (
          permission === 'fullscreen' &&
          requestingUrl.origin === 'https://www.youtube-nocookie.com'
        ) {
          callback(true)
          return
        }
        const trustedRenderer =
          requestingUrl.protocol === 'file:' ||
          (is.dev &&
            requestingUrl.protocol === 'http:' &&
            ['localhost', '127.0.0.1'].includes(requestingUrl.hostname))
        const audioOnly =
          'mediaTypes' in details &&
          details.mediaTypes?.includes('audio') === true &&
          !details.mediaTypes.includes('video')
        callback(
          webContents === BrowserWindow.getAllWindows()[0]?.webContents &&
            details.isMainFrame &&
            trustedRenderer &&
            permission === 'media' &&
            audioOnly
        )
      }
    )

    // Default open or close DevTools by F12 in development
    // and ignore CommandOrControl + R in production.
    // see https://github.com/alex8088/electron-toolkit/tree/master/packages/utils
    app.on('browser-window-created', (_, window) => {
      optimizer.watchWindowShortcuts(window)
    })

    ipcMain.handle('app:get-version', () => app.getVersion())
    ipcMain.handle('app:clipboard:write-text', (event, text: unknown) => {
      if (event.sender !== mainWindow?.webContents || event.senderFrame !== event.sender.mainFrame)
        throw new Error(tr('index.origemInvalidaParaCopiarTexto'))
      if (typeof text !== 'string') throw new Error(tr('index.textoInvalidoParaCopiar'))
      return clipboard.writeText(text)
    })
    ipcMain.handle('app:clipboard:read-text', (event) => {
      if (event.sender !== mainWindow?.webContents || event.senderFrame !== event.sender.mainFrame)
        throw new Error(tr('index.origemInvalidaParaColarTexto'))
      return clipboard.readText()
    })
    registerMediaHandlers()
    ipcMain.handle('app:window-is-visible', () =>
      Boolean(
        mainWindow &&
        !mainWindow.isDestroyed() &&
        mainWindow.isVisible() &&
        !mainWindow.isMinimized() &&
        mainWindow.isFocused()
      )
    )
    registerStartupHandlers()
    registerBackupHandlers()
    registerWindowHandlers()
    registerNotificationHandlers()

    createTray()
    createWindow()

    app.on('activate', function () {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
      else showMainWindow()
    })
  })
  .catch((error) => {
    console.error('Falha ao iniciar a aplicação:', error)
    dialog.showErrorBox(
      tr('index.naoFoiPossivelIniciarO'),
      error instanceof Error ? error.message : String(error)
    )
    app.quit()
  })

// Quit when all windows are closed, except on macOS. There, it's common
// for applications and their menu bar to stay active until the user quits
// explicitly with Cmd + Q.
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

app.on('before-quit', (event) => {
  isQuitting = true
  if (!localApi || apiClosed) return
  event.preventDefault()
  void localApi
    .close()
    .catch((error) => {
      console.error('Falha ao encerrar a API local:', error)
    })
    .finally(() => {
      apiClosed = true
      app.quit()
    })
})

// In this file you can include the rest of your app's specific main process
// code. You can also put them in separate files and require them here.
