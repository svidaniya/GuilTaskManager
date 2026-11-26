import { contextBridge, ipcRenderer } from 'electron'
import type { WorkspaceBackgroundImage } from '../shared/preferences'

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
    importWorkspaceBackgroundImage: (
      dataUrl: string,
      name: string
    ): Promise<WorkspaceBackgroundImage> =>
      invokeNative('app:workspace-background:import', dataUrl, name),
    deleteWorkspaceBackgroundImage: (url: string): Promise<boolean> =>
      invokeNative('app:workspace-background:delete', url),
    importWorkspaceMusic: (): Promise<{ url: string; name: string } | null> =>
      invokeNative('app:workspace-music:import'),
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
  notifications: {
    show: (title: string, description: string): Promise<void> =>
      ipcRenderer.invoke('notifications:show', title, description)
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
