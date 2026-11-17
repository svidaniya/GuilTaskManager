import { app, shell, BrowserWindow, ipcMain } from 'electron'
import { join } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import type { CreateTaskInput, TaskStatus, UpdateTaskInput } from '../shared/task'
import {
  cancelTask,
  closeDatabase,
  completeTask,
  createTask,
  deleteTask,
  getDatabase,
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
  resetTaskTime
} from './database'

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

function registerTaskHandlers(): void {
  ipcMain.handle('tracker:get', () => handleStorageOperation(getTimeTrackerState))
  ipcMain.handle('tracker:start', (_event, id: unknown) =>
    handleStorageOperation(() => startTaskTimer(id as string))
  )
  ipcMain.handle('tracker:pause', (_event, id: unknown) =>
    handleStorageOperation(() => pauseTaskTimer(id as string))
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
}

function handleStorageOperation<T>(
  operation: () => T
): { ok: true; value: T } | { ok: false; error: string } {
  try {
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
  const mainWindow = new BrowserWindow({
    width: 900,
    height: 670,
    minWidth: 500,
    minHeight: 500,
    show: false,
    autoHideMenuBar: true,
    ...(process.platform === 'linux' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false
    }
  })

  mainWindow.on('resize', () => {
    const [width, height] = mainWindow.getSize()
    console.log(`Janela redimensionada para: ${width}x${height}`)
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow.show()
  })

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  // HMR for renderer base on electron-vite cli.
  // Load the remote URL for development or the local html file for production.
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

// This method will be called when Electron has finished
// initialization and is ready to create browser windows.
// Some APIs can only be used after this event occurs.
app.whenReady().then(() => {
  // Set app user model id for windows
  electronApp.setAppUserModelId('com.guil.desktop')

  try {
    getDatabase()
  } catch (error) {
    console.error('Não foi possível inicializar o banco de dados local:', error)
  }

  // Default open or close DevTools by F12 in development
  // and ignore CommandOrControl + R in production.
  // see https://github.com/alex8088/electron-toolkit/tree/master/packages/utils
  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  ipcMain.handle('app:get-version', () => app.getVersion())
  registerPersistenceHandlers()
  registerTaskHandlers()

  createWindow()

  app.on('activate', function () {
    // On macOS it's common to re-create a window in the app when the
    // dock icon is clicked and there are no other windows open.
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

// Quit when all windows are closed, except on macOS. There, it's common
// for applications and their menu bar to stay active until the user quits
// explicitly with Cmd + Q.
app.on('window-all-closed', () => {
  closeDatabase()
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

app.on('before-quit', closeDatabase)

// In this file you can include the rest of your app's specific main process
// code. You can also put them in separate files and require them here.
