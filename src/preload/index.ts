import { contextBridge, ipcRenderer } from 'electron'
import type { WorkspaceBackgroundImage } from '../shared/preferences'
import type { NotificationOptions, NotificationTarget } from '../shared/notifications'

type NativeResult<T> = { ok: true; value: T } | { ok: false; error: string }

async function invokeNative<T>(channel: string, ...args: unknown[]): Promise<T> {
  const result = (await ipcRenderer.invoke(channel, ...args)) as NativeResult<T>
  if (!result.ok) throw new Error(result.error)
  return result.value
}

const api = {
  getApiBaseUrl: (): Promise<string> => ipcRenderer.invoke('api:base-url'),
  getAppVersion: (): Promise<string> => ipcRenderer.invoke('app:get-version'),
  app: {
    copyText: (text: string): Promise<void> => ipcRenderer.invoke('app:clipboard:write-text', text),
    pasteText: (): Promise<string> => ipcRenderer.invoke('app:clipboard:read-text'),
    onRoutineTasksCreated: (callback: () => void): (() => void) => {
      const listener = (): void => callback()
      ipcRenderer.on('app:routine-tasks-created', listener)
      return () => ipcRenderer.removeListener('app:routine-tasks-created', listener)
    },
    importWorkspaceBackgroundImage: (
      dataUrl: string,
      name: string
    ): Promise<WorkspaceBackgroundImage> =>
      invokeNative('app:workspace-background:import', dataUrl, name),
    deleteWorkspaceBackgroundImage: (url: string): Promise<boolean> =>
      invokeNative('app:workspace-background:delete', url),
    importWorkspaceMusic: (): Promise<{ url: string; name: string } | null> =>
      invokeNative('app:workspace-music:import'),
    onBackupActivity: (callback: (active: boolean) => void): (() => void) => {
      const listener = (_event: Electron.IpcRendererEvent, active: boolean): void =>
        callback(active)
      ipcRenderer.on('app:backup-activity', listener)
      return () => ipcRenderer.removeListener('app:backup-activity', listener)
    },
    onSyncActivity: (callback: (active: boolean) => void): (() => void) => {
      const listener = (_event: Electron.IpcRendererEvent, active: boolean): void =>
        callback(active)
      ipcRenderer.on('app:sync-activity', listener)
      return () => ipcRenderer.removeListener('app:sync-activity', listener)
    },
    pickBackupDirectory: (): Promise<string | null> =>
      ipcRenderer.invoke('app:backup-directory:pick'),
    setLanguage: (language: string): Promise<void> =>
      ipcRenderer.invoke('app:language:set', language),
    getStartOnLogin: (): Promise<{ enabled: boolean; canChange: boolean }> =>
      ipcRenderer.invoke('app:login-item:get'),
    setStartOnLogin: (enabled: boolean): Promise<boolean> =>
      ipcRenderer.invoke('app:login-item:set', enabled),
    isWindowVisible: (): Promise<boolean> => ipcRenderer.invoke('app:window-is-visible'),
    onWindowVisibilityChange: (callback: (visible: boolean) => void): (() => void) => {
      const listener = (_event: Electron.IpcRendererEvent, visible: boolean): void =>
        callback(visible)
      ipcRenderer.on('app:window-visibility', listener)
      return () => ipcRenderer.removeListener('app:window-visibility', listener)
    }
  },
  window: {
    hasCustomTitleBar: process.platform === 'win32',
    minimize: (): void => ipcRenderer.send('window:minimize'),
    toggleMaximize: (): void => ipcRenderer.send('window:toggle-maximize'),
    close: (): void => ipcRenderer.send('window:close'),
    isMaximized: (): Promise<boolean> => ipcRenderer.invoke('window:is-maximized'),
    onMaximizedChange: (callback: (maximized: boolean) => void): (() => void) => {
      const listener = (_event: Electron.IpcRendererEvent, maximized: boolean): void =>
        callback(maximized)
      ipcRenderer.on('window:maximized', listener)
      return () => ipcRenderer.removeListener('window:maximized', listener)
    }
  },
  notifications: {
    isMinimized: (): Promise<boolean> => ipcRenderer.invoke('notifications:is-minimized'),
    onNavigate: (callback: (target: NotificationTarget) => void): (() => void) => {
      const listener = (_event: Electron.IpcRendererEvent, target: NotificationTarget): void =>
        callback(target)
      ipcRenderer.on('notifications:navigate', listener)
      return () => ipcRenderer.removeListener('notifications:navigate', listener)
    },
    onRequested: (callback: (options: NotificationOptions) => void): (() => void) => {
      const listener = (_event: Electron.IpcRendererEvent, options: NotificationOptions): void =>
        callback(options)
      ipcRenderer.on('notifications:requested', listener)
      return () => ipcRenderer.removeListener('notifications:requested', listener)
    },
    show: (options: NotificationOptions): Promise<void> =>
      ipcRenderer.invoke('notifications:show', options)
  }
}

// Use `contextBridge` APIs to expose Electron APIs to
// renderer only if context isolation is enabled, otherwise
// just add to the DOM global.
if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('api', api)
  } catch (error) {
    console.error(error)
  }
}
