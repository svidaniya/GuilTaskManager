import { contextBridge, ipcRenderer } from 'electron'
import type { Profile, BackupPreview } from '../shared/profile'
import type { AISettings, AISettingsInput, AIChatState } from '../shared/ai'
import type { WorkspaceBackgroundImage } from '../shared/preferences'
import type {
  CreateTaskInput,
  Task,
  TaskStatus,
  UpdateTaskInput,
  TaskStatusDefinition,
  TaskStatusInput,
  Tag,
  TagInput,
  TimeTrackerState,
  TimeSession,
  TimeSessionInput,
  TaskTemplate,
  SaveTaskTemplateInput,
  TaskTemplateContent
} from '../shared/task'
import type { TaskRoutine } from '../shared/task'

type StorageResult<T> = { ok: true; value: T } | { ok: false; error: string }

async function invokeStorage<T>(channel: string, ...args: unknown[]): Promise<T> {
  const result = (await ipcRenderer.invoke(channel, ...args)) as StorageResult<T>
  if (!result.ok) throw new Error(result.error)
  return result.value
}

// Custom APIs for renderer
const api = {
  ai: {
    settings: (): Promise<AISettings> => invokeStorage('ai:settings'),
    save: (input: AISettingsInput): Promise<AISettings> => invokeStorage('ai:save', input),
    removeKey: (): Promise<AISettings> => invokeStorage('ai:remove-key'),
    deactivate: (): Promise<AISettings> => invokeStorage('ai:deactivate'),
    chat: (): Promise<AIChatState> => invokeStorage('ai:chat'),
    send: (text: string): Promise<AIChatState> => invokeStorage('ai:send', text),
    transcribe: async (audioBase64: string, mimeType: string): Promise<string> => {
      const payload = (await ipcRenderer.invoke('ai:transcribe', audioBase64, mimeType)) as string
      const result = JSON.parse(payload) as StorageResult<string>
      if (!result.ok) throw new Error(result.error)
      return result.value
    },
    cancel: (): Promise<void> => invokeStorage('ai:cancel'),
    clear: (): Promise<AIChatState> => invokeStorage('ai:clear')
  },
  profiles: {
    deleteAllTasks: (id: string): Promise<number> =>
      invokeStorage('profiles:delete-all-tasks', id),
    delete: (id: string): Promise<void> => invokeStorage('profiles:delete', id),
    list: (): Promise<Profile[]> => invokeStorage('profiles:list'),
    databasePath: (id: string): Promise<string | null> =>
      invokeStorage('profiles:database-path', id),
    save: (input: { name: string; avatar: string | null }, id?: string): Promise<Profile> =>
      invokeStorage('profiles:save', input, id),
    activate: (id: string): Promise<Profile> => invokeStorage('profiles:activate', id),
    leave: (): Promise<void> => invokeStorage('profiles:leave')
  },
  backup: {
    export: (): Promise<boolean> => invokeStorage('backup:export'),
    inspect: (): Promise<BackupPreview | null> => invokeStorage('backup:inspect'),
    restore: (token: string): Promise<string> => invokeStorage('backup:restore', token)
  },
  getAppVersion: (): Promise<string> => ipcRenderer.invoke('app:get-version'),
  app: {
    importWorkspaceBackgroundImage: (
      dataUrl: string,
      name: string
    ): Promise<WorkspaceBackgroundImage> =>
      invokeStorage('app:workspace-background:import', dataUrl, name),
    deleteWorkspaceBackgroundImage: (url: string): Promise<boolean> =>
      invokeStorage('app:workspace-background:delete', url),
    importWorkspaceMusic: (): Promise<{ url: string; name: string } | null> =>
      invokeStorage('app:workspace-music:import'),
    resolveLegacyWorkspaceMusic: (url: string): Promise<{ url: string; name: string } | null> =>
      invokeStorage('app:workspace-music:resolve-legacy', url),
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
    },
  },
  notifications: {
    show: (title: string, description: string): Promise<void> =>
      ipcRenderer.invoke('notifications:show', title, description)
  },
  storage: {
    get: (key: string): Promise<unknown | null> => invokeStorage('storage:get', key),
    set: (key: string, value: unknown): Promise<void> =>
      invokeStorage<boolean>('storage:set', key, value).then(() => undefined),
    remove: (key: string): Promise<boolean> => invokeStorage('storage:remove', key)
  },
  tasks: {
    list: (): Promise<Task[]> => invokeStorage('tasks:list'),
    create: (input: CreateTaskInput): Promise<Task> => invokeStorage('tasks:create', input),
    update: (id: string, input: UpdateTaskInput): Promise<Task> =>
      invokeStorage('tasks:update', id, input),
    setStatus: (id: string, status: TaskStatus): Promise<Task> =>
      invokeStorage('tasks:set-status', id, status),
    complete: (id: string): Promise<Task> => invokeStorage('tasks:complete', id),
    reopen: (id: string): Promise<Task> => invokeStorage('tasks:reopen', id),
    cancel: (id: string): Promise<Task> => invokeStorage('tasks:cancel', id),
    delete: (id: string): Promise<boolean> => invokeStorage('tasks:delete', id)
  },
  templates: {
    list: (): Promise<TaskTemplate[]> => invokeStorage('templates:list'),
    save: (input: SaveTaskTemplateInput, id?: string): Promise<TaskTemplate> =>
      invokeStorage('templates:save', input, id),
    duplicate: (id: string): Promise<TaskTemplate> => invokeStorage('templates:duplicate', id),
    delete: (id: string): Promise<boolean> => invokeStorage('templates:delete', id),
    createTask: (content: TaskTemplateContent): Promise<Task> =>
      invokeStorage('templates:create-task', content)
  },
  routines: {
    list: (): Promise<TaskRoutine[]> => invokeStorage('routines:list'),
    save: (routine: TaskRoutine): Promise<TaskRoutine> => invokeStorage('routines:save', routine),
    delete: (id: string): Promise<boolean> => invokeStorage('routines:delete', id),
    setPaused: (id: string, paused: boolean, itemId?: string): Promise<TaskRoutine> =>
      invokeStorage('routines:pause', id, paused, itemId)
  },
  tracker: {
    get: (): Promise<TimeTrackerState> => invokeStorage('tracker:get'),
    start: (taskId: string): Promise<TimeTrackerState> => invokeStorage('tracker:start', taskId),
    pause: (taskId: string, endedAt?: string): Promise<TimeTrackerState> =>
      invokeStorage('tracker:pause', taskId, endedAt),
    reset: (taskId: string): Promise<TimeTrackerState> => invokeStorage('tracker:reset', taskId),
    sessions: {
      list: (taskId: string): Promise<TimeSession[]> =>
        invokeStorage('tracker:sessions:list', taskId),
      create: (taskId: string, input: TimeSessionInput): Promise<TimeTrackerState> =>
        invokeStorage('tracker:sessions:create', taskId, input),
      update: (id: string, input: TimeSessionInput): Promise<TimeTrackerState> =>
        invokeStorage('tracker:sessions:update', id, input),
      delete: (id: string): Promise<TimeTrackerState> =>
        invokeStorage('tracker:sessions:delete', id)
    }
  },
  statuses: {
    list: (): Promise<TaskStatusDefinition[]> => invokeStorage('statuses:list'),
    reset: (): Promise<TaskStatusDefinition[]> => invokeStorage('statuses:reset'),
    save: (input: TaskStatusInput, previousName?: string): Promise<TaskStatusDefinition[]> =>
      invokeStorage('statuses:save', input, previousName),
    delete: (name: string, replacement: string): Promise<TaskStatusDefinition[]> =>
      invokeStorage('statuses:delete', name, replacement)
  },
  tags: {
    list: (): Promise<Tag[]> => invokeStorage('tags:list'),
    save: (input: TagInput, id?: string): Promise<Tag[]> => invokeStorage('tags:save', input, id),
    delete: (id: string): Promise<Tag[]> => invokeStorage('tags:delete', id)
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
