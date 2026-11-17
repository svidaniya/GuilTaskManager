import { contextBridge, ipcRenderer } from 'electron'

type StorageResult<T> = { ok: true; value: T } | { ok: false; error: string }

async function invokeStorage<T>(channel: string, ...args: unknown[]): Promise<T> {
  const result = (await ipcRenderer.invoke(channel, ...args)) as StorageResult<T>
  if (!result.ok) throw new Error(result.error)
  return result.value
}

// Custom APIs for renderer
const api = {
  getAppVersion: (): Promise<string> => ipcRenderer.invoke('app:get-version'),
  storage: {
    get: (key: string): Promise<unknown | null> => invokeStorage('storage:get', key),
    set: (key: string, value: unknown): Promise<void> =>
      invokeStorage<boolean>('storage:set', key, value).then(() => undefined),
    remove: (key: string): Promise<boolean> => invokeStorage('storage:remove', key)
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
