import {
  app,
  shell,
  BrowserWindow,
  ipcMain,
  dialog,
  session,
  Notification,
  Tray,
  Menu,
  protocol,
  type OpenDialogOptions
} from 'electron'
import AutoLaunch from 'auto-launch'
import { copyFile, mkdir, readFile, writeFile, stat, unlink } from 'node:fs/promises'
import {
  listProfiles,
  saveProfile,
  deleteProfile,
  activateProfile,
  leaveProfile,
  requireProfile,
  getProfileDatabasePath,
  deleteAllProfileTasks
} from './profiles'
import { exportBackup, inspectBackup, restoreBackup } from './backup'
import {
  getAISettings,
  saveAISettings,
  removeAIKey,
  deactivateAI,
  getAIChat,
  sendAIMessage,
  cancelAIChat,
  clearAIChat,
  transcribeAIMessage,
  interruptAIChats,
  forgetAIProfile
} from './ai'
import { basename, extname, join, resolve, sep } from 'path'
import { randomUUID } from 'node:crypto'
import { MAX_WORKSPACE_BACKGROUND_IMAGE_SIZE_MB } from '../shared/preferences'
import { fileURLToPath } from 'node:url'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import type {
  CreateTaskInput,
  TaskStatus,
  UpdateTaskInput,
  SaveTaskTemplateInput,
  TaskTemplateContent
} from '../shared/task'
import {
  cancelTask,
  closeDatabase,
  completeTask,
  createTask,
  deleteTask,
  listTasks,
  readSetting,
  removeSetting,
  reopenTask,
  setTaskStatus,
  listTaskStatuses,
  saveTaskStatus,
  deleteTaskStatus,
  resetTaskStatuses,
  listTags,
  saveTag,
  deleteTag,
  updateTask,
  writeSetting,
  getTimeTrackerState,
  startTaskTimer,
  pauseTaskTimer,
  listTimeSessions,
  createTimeSession,
  updateTimeSession,
  deleteTimeSession,
  resetTaskTime,
  listTaskTemplates,
  saveTaskTemplate,
  duplicateTaskTemplate,
  deleteTaskTemplate,
  createTasksFromTemplate,
  listTaskRoutines,
  saveTaskRoutine,
  deleteTaskRoutine,
  setRoutinePaused,
  processTaskRoutineOccurrences
} from './database'

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'guil-music',
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true }
  },
  {
    scheme: 'guil-background',
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true }
  }
])

let mainWindow: BrowserWindow | null = null
let tray: Tray | null = null
let isQuitting = false
let linuxAutoLauncher: AutoLaunch | null = null
const hasSingleInstanceLock = app.requestSingleInstanceLock()
const icon = join(__dirname, '../../resources/icon.ico')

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
  if (!app.isPackaged)
    throw new Error('A inicialização automática só pode ser alterada na versão instalada.')

  if (process.platform === 'linux') {
    const launcher = getLinuxAutoLauncher()
    if (enabled) await launcher.enable()
    else await launcher.disable()
    const actualState = await launcher.isEnabled()
    if (actualState !== enabled) throw new Error('O sistema não confirmou a alteração.')
    return actualState
  }

  app.setLoginItemSettings({
    openAtLogin: enabled,
    path: app.getPath('exe')
  })
  const actualState = app.getLoginItemSettings().openAtLogin
  if (actualState !== enabled) throw new Error('O sistema não confirmou a alteração.')
  return actualState
}

function registerStartupHandlers(): void {
  ipcMain.handle('app:login-item:get', async () => getStartOnLogin())
  ipcMain.handle('app:login-item:set', async (_event, enabled: unknown) => {
    if (typeof enabled !== 'boolean') throw new Error('O estado de inicialização é inválido.')
    return setStartOnLogin(enabled)
  })
}

function registerPersistenceHandlers(): void {
  ipcMain.handle('storage:get', (_event, key: unknown) =>
    handleStorageOperation(() => readSetting(key as string))
  )
  ipcMain.handle('storage:set', (_event, key: unknown, value: unknown) =>
    handleStorageOperation(() => {
      writeSetting(key as string, value)
      return true
    })
  )
  ipcMain.handle('storage:remove', (_event, key: unknown) =>
    handleStorageOperation(() => removeSetting(key as string))
  )
}

function registerNotificationHandlers(): void {
  ipcMain.handle(
    'notifications:show',
    (_event, title: unknown, description: unknown): Promise<void> => {
      if (typeof title !== 'string' || typeof description !== 'string')
        throw new Error('Conteúdo da notificação inválido.')
      return showNativeNotification(title, description)
    }
  )
}

function showNativeNotification(title: string, description: string): Promise<void> {
  if (!Notification.isSupported())
    return Promise.reject(
      new Error('Notificações da área de trabalho não são suportadas neste sistema.')
    )
  return new Promise((resolve, reject) => {
    const notification = new Notification({ title, body: description, silent: true })
    const timeout = setTimeout(
      () => reject(new Error('O sistema não confirmou a exibição da notificação.')),
      5000
    )
    notification.once('show', () => {
      clearTimeout(timeout)
      resolve()
    })
    notification.once('failed', (_event, error) => {
      clearTimeout(timeout)
      reject(new Error(error))
    })
    try {
      notification.show()
    } catch (error) {
      clearTimeout(timeout)
      reject(error)
    }
  })
}

function registerTaskHandlers(): void {
  ipcMain.handle('tracker:get', () => handleStorageOperation(getTimeTrackerState))
  ipcMain.handle('tracker:start', (_event, id: unknown) =>
    handleStorageOperation(() => startTaskTimer(id as string))
  )
  ipcMain.handle('tracker:pause', (_event, id: unknown, endedAt: unknown) =>
    handleStorageOperation(() => pauseTaskTimer(id as string, endedAt as string | undefined))
  )
  ipcMain.handle('tracker:reset', (_event, id: unknown) =>
    handleStorageOperation(() => resetTaskTime(id as string))
  )
  ipcMain.handle('tracker:sessions:list', (_event, id: unknown) =>
    handleStorageOperation(() => listTimeSessions(id as string))
  )
  ipcMain.handle('tracker:sessions:create', (_event, id: unknown, input: unknown) =>
    handleStorageOperation(() =>
      createTimeSession(id as string, input as import('../shared/task').TimeSessionInput)
    )
  )
  ipcMain.handle('tracker:sessions:update', (_event, id: unknown, input: unknown) =>
    handleStorageOperation(() =>
      updateTimeSession(id as string, input as import('../shared/task').TimeSessionInput)
    )
  )
  ipcMain.handle('tracker:sessions:delete', (_event, id: unknown) =>
    handleStorageOperation(() => deleteTimeSession(id as string))
  )
  ipcMain.handle('tags:list', () => handleStorageOperation(listTags))
  ipcMain.handle('tags:save', (_event, input: unknown, id: unknown) =>
    handleStorageOperation(() =>
      saveTag(input as import('../shared/task').TagInput, id as string | undefined)
    )
  )
  ipcMain.handle('tags:delete', (_event, id: unknown) =>
    handleStorageOperation(() => deleteTag(id as string))
  )
  ipcMain.handle('statuses:list', () => handleStorageOperation(listTaskStatuses))
  ipcMain.handle('statuses:reset', () => handleStorageOperation(resetTaskStatuses))
  ipcMain.handle('statuses:save', (_event, input: unknown, previous: unknown) =>
    handleStorageOperation(() =>
      saveTaskStatus(
        input as import('../shared/task').TaskStatusInput,
        previous as string | undefined
      )
    )
  )
  ipcMain.handle('statuses:delete', (_event, name: unknown, replacement: unknown) =>
    handleStorageOperation(() => deleteTaskStatus(name as string, replacement as string))
  )
  ipcMain.handle('tasks:list', () => handleStorageOperation(listTasks))
  ipcMain.handle('tasks:create', (_event, input: unknown) =>
    handleStorageOperation(() => createTask(input as CreateTaskInput))
  )
  ipcMain.handle('tasks:update', (_event, id: unknown, input: unknown) =>
    handleStorageOperation(() => updateTask(id as string, input as UpdateTaskInput))
  )
  ipcMain.handle('tasks:set-status', (_event, id: unknown, status: unknown) =>
    handleStorageOperation(() => setTaskStatus(id as string, status as TaskStatus))
  )
  ipcMain.handle('tasks:complete', (_event, id: unknown) =>
    handleStorageOperation(() => completeTask(id as string))
  )
  ipcMain.handle('tasks:reopen', (_event, id: unknown) =>
    handleStorageOperation(() => reopenTask(id as string))
  )
  ipcMain.handle('tasks:cancel', (_event, id: unknown) =>
    handleStorageOperation(() => cancelTask(id as string))
  )
  ipcMain.handle('tasks:delete', (_event, id: unknown) =>
    handleStorageOperation(() => deleteTask(id as string))
  )
  ipcMain.handle('templates:list', () => handleStorageOperation(listTaskTemplates))
  ipcMain.handle('templates:save', (_event, input: unknown, id: unknown) =>
    handleStorageOperation(() =>
      saveTaskTemplate(input as SaveTaskTemplateInput, id as string | undefined)
    )
  )
  ipcMain.handle('templates:duplicate', (_event, id: unknown) =>
    handleStorageOperation(() => duplicateTaskTemplate(id as string))
  )
  ipcMain.handle('templates:delete', (_event, id: unknown) =>
    handleStorageOperation(() => deleteTaskTemplate(id as string))
  )
  ipcMain.handle('templates:create-task', (_event, input: unknown) =>
    handleStorageOperation(() => createTasksFromTemplate(input as TaskTemplateContent))
  )
  ipcMain.handle('routines:list', () => handleStorageOperation(listTaskRoutines))
  ipcMain.handle('routines:save', (_event, routine: unknown) =>
    handleStorageOperation(() => {
      const saved = saveTaskRoutine(routine as import('../shared/task').TaskRoutine)
      runDueTaskRoutines()
      return saved
    })
  )
  ipcMain.handle('routines:delete', (_event, id: unknown) =>
    handleStorageOperation(() => deleteTaskRoutine(id as string))
  )
  ipcMain.handle('routines:pause', (_event, id: unknown, paused: unknown, itemId: unknown) =>
    handleStorageOperation(() =>
      setRoutinePaused(
        id as string,
        paused === true,
        typeof itemId === 'string' ? itemId : undefined
      )
    )
  )
}

function runDueTaskRoutines(): void {
  try {
    requireProfile()
    const executions = processTaskRoutineOccurrences()
    for (const execution of executions) {
      if (!execution.taskTitles.length) continue
      const visibleTitles = execution.taskTitles.slice(0, 3).map((title) => `• ${title}`)
      const remainingCount = execution.taskTitles.length - visibleTitles.length
      if (remainingCount > 0) {
        visibleTitles.push(
          `+ ${remainingCount} ${remainingCount === 1 ? 'outra tarefa' : 'outras tarefas'}`
        )
      }
      const title =
        execution.taskTitles.length === 1
          ? 'Nova tarefa criada pela rotina'
          : 'Novas tarefas criadas pela rotina'
      const body = [`Rotina: ${execution.routineName}`, ...visibleTitles].join('\n')
      void showNativeNotification(title, body).catch(() => {
        // A indisponibilidade do sistema de notificações não afeta a execução da rotina.
      })
    }
  } catch {
    // No active profile, there are no profile routines to process.
  }
}

function handleStorageOperation<T>(
  operation: () => T,
  needsProfile = true
): { ok: true; value: T } | { ok: false; error: string } {
  try {
    if (needsProfile) requireProfile()
    return { ok: true, value: operation() }
  } catch (error) {
    console.error('Falha na persistência local:', error)
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Não foi possível acessar os dados locais.'
    }
  }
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

function createTray(): void {
  if (process.platform !== 'win32' || tray) return

  tray = new Tray(icon)
  tray.setToolTip('GuiL')
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Abrir GuiL', click: showMainWindow },
      { type: 'separator' },
      {
        label: 'Sair',
        click: () => {
          app.quit()
        }
      }
    ])
  )
  tray.on('click', showMainWindow)
}

// This method will be called when Electron has finished
// initialization and is ready to create browser windows.
// Some APIs can only be used after this event occurs.
app.whenReady().then(() => {
  if (!hasSingleInstanceLock) return

  protocol.handle('guil-music', async (request) => {
    try {
      const url = new URL(request.url)
      const filename = decodeURIComponent(url.pathname.replace(/^\/+/, ''))
      if (
        url.hostname !== 'workspace' ||
        basename(filename) !== filename ||
        !/^[0-9a-f-]{36}\.(mp3|wav|ogg|m4a|aac|flac)$/i.test(filename)
      )
        return new Response('Not found', { status: 404 })

      const filePath = join(app.getPath('userData'), 'data', 'workspace-music', filename)
      const data = await readFile(filePath)
      const extension = extname(filename).slice(1).toLowerCase()
      const contentTypes: Record<string, string> = {
        mp3: 'audio/mpeg',
        wav: 'audio/wav',
        ogg: 'audio/ogg',
        m4a: 'audio/mp4',
        aac: 'audio/aac',
        flac: 'audio/flac'
      }
      return new Response(new Uint8Array(data), {
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Content-Type': contentTypes[extension] ?? 'application/octet-stream'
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
        !/^[0-9a-f-]{36}\.(png|jpg|webp)$/i.test(filename)
      )
        return new Response('Not found', { status: 404 })

      const filePath = join(app.getPath('userData'), 'data', 'workspace-backgrounds', filename)
      const data = await readFile(filePath)
      const extension = extname(filename).slice(1).toLowerCase()
      const contentType =
        extension === 'png' ? 'image/png' : extension === 'webp' ? 'image/webp' : 'image/jpeg'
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

  // Development notifications use Electron's executable identity on Windows.
  electronApp.setAppUserModelId(is.dev ? process.execPath : 'com.guil.desktop')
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

  ipcMain.handle('profiles:list', () => handleStorageOperation(listProfiles, false))
  ipcMain.handle('profiles:database-path', (_event, id: unknown) =>
    handleStorageOperation(() => {
      if (app.isPackaged) return null
      if (typeof id !== 'string') throw new Error('Perfil inválido.')
      return getProfileDatabasePath(id)
    }, false)
  )
  ipcMain.handle('profiles:delete-all-tasks', (_event, id: unknown) =>
    handleStorageOperation(() => {
      if (app.isPackaged) throw new Error('Esta ação só está disponível em desenvolvimento.')
      if (typeof id !== 'string') throw new Error('Perfil inválido.')
      return deleteAllProfileTasks(id)
    }, false)
  )
  ipcMain.handle('profiles:delete', (_event, id) =>
    handleStorageOperation(() => {
      deleteProfile(id)
      forgetAIProfile(id)
    }, false)
  )
  ipcMain.handle('profiles:save', (_event, input, id) =>
    handleStorageOperation(() => saveProfile(input, id), false)
  )
  ipcMain.handle('profiles:activate', (_event, id) =>
    handleStorageOperation(() => {
      interruptAIChats()
      const profile = activateProfile(id)
      runDueTaskRoutines()
      return profile
    }, false)
  )
  ipcMain.handle('profiles:leave', () =>
    handleStorageOperation(() => {
      interruptAIChats()
      leaveProfile()
    })
  )
  ipcMain.handle('backup:restore', (_event, token) =>
    handleStorageOperation(() => {
      interruptAIChats()
      return restoreBackup(token)
    })
  )
  ipcMain.handle('ai:settings', () => handleStorageOperation(getAISettings))
  ipcMain.handle('ai:save', async (_event, input) => {
    try {
      return { ok: true, value: await saveAISettings(input) }
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Não foi possível ativar o assistente.'
      }
    }
  })
  ipcMain.handle('ai:deactivate', () => handleStorageOperation(deactivateAI))
  ipcMain.handle('ai:remove-key', () => handleStorageOperation(removeAIKey))
  ipcMain.handle('ai:chat', () => handleStorageOperation(getAIChat))
  ipcMain.handle('ai:transcribe', async (_event, audioBase64: unknown, mimeType: unknown) => {
    try {
      const maxBase64Length = Math.ceil((24 * 1024 * 1024) / 3) * 4
      if (
        typeof audioBase64 !== 'string' ||
        audioBase64.length === 0 ||
        audioBase64.length > maxBase64Length ||
        audioBase64.length % 4 !== 0 ||
        !/^[A-Za-z0-9+/]*={0,2}$/.test(audioBase64)
      )
        throw new Error('A gravação de áudio está inválida ou excede o limite de 24 MB.')
      if (typeof mimeType !== 'string') throw new Error('O formato da gravação está inválido.')
      const audio = Buffer.from(audioBase64, 'base64')
      if (
        audio.length === 0 ||
        audio.length > 24 * 1024 * 1024 ||
        audio.toString('base64') !== audioBase64
      )
        throw new Error('A gravação de áudio está inválida ou excede o limite de 24 MB.')
      // A primitive response avoids Electron structured-clone failures for
      // values originating in platform APIs used during fetch/transcription.
      return JSON.stringify({ ok: true, value: await transcribeAIMessage(audio, mimeType) })
    } catch (error) {
      return JSON.stringify({
        ok: false,
        error: error instanceof Error ? error.message : 'Não foi possível transcrever o áudio.'
      })
    }
  })
  ipcMain.handle('ai:cancel', () => handleStorageOperation(cancelAIChat))
  ipcMain.handle('ai:clear', () => handleStorageOperation(clearAIChat))
  ipcMain.handle('ai:send', async (_event, text) => {
    try {
      return { ok: true, value: await sendAIMessage(text) }
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Não foi possível enviar a mensagem.'
      }
    }
  })
  ipcMain.handle('backup:export', async () => {
    try {
      const content = exportBackup()
      const result = await dialog.showSaveDialog({
        title: 'Exportar backup do perfil',
        defaultPath: `GuiL-backup-${new Date().toISOString().slice(0, 10)}.json`,
        filters: [{ name: 'Backup JSON', extensions: ['json'] }]
      })
      if (result.canceled || !result.filePath) return { ok: true, value: false }
      await writeFile(result.filePath, content, 'utf8')
      return { ok: true, value: true }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'Falha ao exportar.' }
    }
  })
  ipcMain.handle('backup:inspect', async () => {
    try {
      requireProfile()
      const result = await dialog.showOpenDialog({
        title: 'Selecionar backup',
        properties: ['openFile'],
        filters: [{ name: 'Backup JSON', extensions: ['json'] }]
      })
      if (result.canceled) return { ok: true, value: null }
      if ((await stat(result.filePaths[0])).size > 50 * 1024 * 1024)
        throw new Error('O limite do backup é 50 MB.')
      return { ok: true, value: inspectBackup(await readFile(result.filePaths[0], 'utf8')) }
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Falha ao validar backup.'
      }
    }
  })

  // Default open or close DevTools by F12 in development
  // and ignore CommandOrControl + R in production.
  // see https://github.com/alex8088/electron-toolkit/tree/master/packages/utils
  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  ipcMain.handle('app:get-version', () => app.getVersion())
  ipcMain.handle(
    'app:workspace-background:import',
    async (_event, dataUrl: unknown, imageName: unknown) => {
      try {
        if (
          typeof dataUrl !== 'string' ||
          typeof imageName !== 'string'
        )
          throw new Error('Os dados da imagem são inválidos.')
        const match =
          /^data:(image\/(?:png|jpeg|webp));base64,([a-z\d+/]+=*)$/i.exec(dataUrl)
        if (!match) throw new Error('Formato de imagem não suportado.')
        const mimeType = match[1].toLowerCase()
        const base64 = match[2]
        const extension =
          mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg'
        const buffer = Buffer.from(base64, 'base64')
        if (buffer.byteLength > MAX_WORKSPACE_BACKGROUND_IMAGE_SIZE_MB * 1024 * 1024)
          throw new Error(
            `A imagem deve ter no máximo ${MAX_WORKSPACE_BACKGROUND_IMAGE_SIZE_MB} MB.`
          )
        const name = basename(imageName.trim()).slice(0, 255)
        if (!name) throw new Error('O nome da imagem é inválido.')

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
        if (!isPng && !isJpeg && !isWebp)
          throw new Error('O conteúdo do arquivo não corresponde ao formato da imagem.')

        const directory = join(app.getPath('userData'), 'data', 'workspace-backgrounds')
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
          error: error instanceof Error ? error.message : 'Não foi possível importar a imagem.'
        }
      }
    }
  )
  ipcMain.handle('app:workspace-background:delete', async (_event, imageUrl: unknown) => {
    try {
      if (typeof imageUrl !== 'string') throw new Error('O endereço da imagem é inválido.')
      const url = new URL(imageUrl)
      const filename = decodeURIComponent(url.pathname.replace(/^\/+/, ''))
      if (
        url.protocol !== 'guil-background:' ||
        url.hostname !== 'workspace' ||
        basename(filename) !== filename ||
        !/^[0-9a-f-]{36}\.(png|jpg|webp)$/i.test(filename)
      )
        throw new Error('O endereço da imagem é inválido.')
      const filePath = join(app.getPath('userData'), 'data', 'workspace-backgrounds', filename)
      await unlink(filePath)
      return { ok: true, value: true }
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'ENOENT')
        return { ok: true, value: false }
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Não foi possível excluir a imagem.'
      }
    }
  })
  ipcMain.handle('app:workspace-music:import', async () => {
    try {
      const options: OpenDialogOptions = {
        title: 'Importar música de fundo do workspace',
        properties: ['openFile'],
        filters: [
          { name: 'Arquivos de áudio', extensions: ['mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac'] }
        ]
      }
      const result = mainWindow && !mainWindow.isDestroyed()
        ? await dialog.showOpenDialog(mainWindow, options)
        : await dialog.showOpenDialog(options)
      if (result.canceled || !result.filePaths[0]) return { ok: true, value: null }

      const sourcePath = result.filePaths[0]
      const extension = extname(sourcePath).slice(1).toLowerCase()
      if (!['mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac'].includes(extension))
        throw new Error('Formato de áudio não suportado.')
      if ((await stat(sourcePath)).size > 100 * 1024 * 1024)
        throw new Error('O arquivo de áudio deve ter no máximo 100 MB.')

      const musicDirectory = join(app.getPath('userData'), 'data', 'workspace-music')
      await mkdir(musicDirectory, { recursive: true })
      const destinationPath = join(musicDirectory, `${randomUUID()}.${extension}`)
      await copyFile(sourcePath, destinationPath)
      return {
        ok: true,
        value: { url: `guil-music://workspace/${basename(destinationPath)}`, name: basename(sourcePath) }
      }
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Não foi possível importar a música.'
      }
    }
  })
  ipcMain.handle('app:workspace-music:resolve-legacy', async (_event, url: unknown) => {
    try {
      if (typeof url !== 'string' || !url.startsWith('file:'))
        throw new Error('O caminho da música antiga é inválido.')
      const legacyPath = resolve(fileURLToPath(url))
      const musicDirectory = resolve(join(app.getPath('userData'), 'data', 'workspace-music'))
      if (!legacyPath.startsWith(`${musicDirectory}${sep}`))
        throw new Error('O arquivo antigo não pertence à pasta de músicas do GuiL.')
      const filename = basename(legacyPath)
      const extension = extname(filename).slice(1).toLowerCase()
      if (!/^[0-9a-f-]{36}$/i.test(basename(filename, extname(filename))) ||
          !['mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac'].includes(extension))
        throw new Error('O arquivo antigo da música é inválido.')
      await stat(legacyPath)
      return {
        ok: true,
        value: { url: `guil-music://workspace/${filename}`, name: filename }
      }
    } catch {
      return { ok: true, value: null }
    }
  })
  ipcMain.handle(
    'app:window-is-visible',
    () =>
      Boolean(
        mainWindow &&
          !mainWindow.isDestroyed() &&
          mainWindow.isVisible() &&
          !mainWindow.isMinimized() &&
          mainWindow.isFocused()
      )
  )
  registerStartupHandlers()
  registerPersistenceHandlers()
  registerNotificationHandlers()
  registerTaskHandlers()

  runDueTaskRoutines()
  setInterval(runDueTaskRoutines, 60_000)

  createTray()
  createWindow()

  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
    else showMainWindow()
  })
})

// Quit when all windows are closed, except on macOS. There, it's common
// for applications and their menu bar to stay active until the user quits
// explicitly with Cmd + Q.
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

app.on('before-quit', () => {
  isQuitting = true
})
app.on('before-quit', closeDatabase)
app.on('before-quit', interruptAIChats)

// In this file you can include the rest of your app's specific main process
// code. You can also put them in separate files and require them here.
