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

import type { Profile, BackupPreview } from '../shared/profile'
import type { AISettings, AISettingsInput, AIChatState } from '../shared/ai'
import type { WorkspaceBackgroundImage } from '../shared/preferences'
export {}

declare global {
  interface Window {
    api: {
      ai: {
        settings: () => Promise<AISettings>
        save: (input: AISettingsInput) => Promise<AISettings>
        removeKey: () => Promise<AISettings>
        deactivate: () => Promise<AISettings>
        chat: () => Promise<AIChatState>
        send: (text: string) => Promise<AIChatState>
        transcribe: (audioBase64: string, mimeType: string) => Promise<string>
        cancel: () => Promise<void>
        clear: () => Promise<AIChatState>
      }
      profiles: {
        deleteAllTasks: (id: string) => Promise<number>
        delete: (id: string) => Promise<void>
        list: () => Promise<Profile[]>
        databasePath: (id: string) => Promise<string | null>
        save: (input: { name: string; avatar: string | null }, id?: string) => Promise<Profile>
        activate: (id: string) => Promise<Profile>
        leave: () => Promise<void>
      }
      backup: {
        export: () => Promise<boolean>
        inspect: () => Promise<BackupPreview | null>
        restore: (token: string) => Promise<string>
      }
      getAppVersion: () => Promise<string>
      app: {
        importWorkspaceBackgroundImage: (
          dataUrl: string,
          name: string
        ) => Promise<WorkspaceBackgroundImage>
        deleteWorkspaceBackgroundImage: (url: string) => Promise<boolean>
        importWorkspaceMusic: () => Promise<{ url: string; name: string } | null>
        resolveLegacyWorkspaceMusic: (url: string) => Promise<{ url: string; name: string } | null>
        getStartOnLogin: () => Promise<{ enabled: boolean; canChange: boolean }>
        setStartOnLogin: (enabled: boolean) => Promise<boolean>
        isWindowVisible: () => Promise<boolean>
        onWindowVisibilityChange: (callback: (visible: boolean) => void) => () => void
      }
      notifications: {
        show: (title: string, description: string) => Promise<void>
      }
      storage: {
        get: (key: string) => Promise<unknown | null>
        set: (key: string, value: unknown) => Promise<void>
        remove: (key: string) => Promise<boolean>
      }
      tasks: {
        list: () => Promise<Task[]>
        create: (input: CreateTaskInput) => Promise<Task>
        update: (id: string, input: UpdateTaskInput) => Promise<Task>
        setStatus: (id: string, status: TaskStatus) => Promise<Task>
        complete: (id: string) => Promise<Task>
        reopen: (id: string) => Promise<Task>
        cancel: (id: string) => Promise<Task>
        delete: (id: string) => Promise<boolean>
      }
      templates: {
        list: () => Promise<TaskTemplate[]>
        save: (input: SaveTaskTemplateInput, id?: string) => Promise<TaskTemplate>
        duplicate: (id: string) => Promise<TaskTemplate>
        delete: (id: string) => Promise<boolean>
        createTask: (content: TaskTemplateContent) => Promise<Task>
      }
      routines: {
        list: () => Promise<TaskRoutine[]>
        save: (routine: TaskRoutine) => Promise<TaskRoutine>
        delete: (id: string) => Promise<boolean>
        setPaused: (id: string, paused: boolean, itemId?: string) => Promise<TaskRoutine>
      }
      tracker: {
        get: () => Promise<TimeTrackerState>
        start: (taskId: string) => Promise<TimeTrackerState>
        pause: (taskId: string, endedAt?: string) => Promise<TimeTrackerState>
        reset: (taskId: string) => Promise<TimeTrackerState>
        sessions: {
          list: (taskId: string) => Promise<TimeSession[]>
          create: (taskId: string, input: TimeSessionInput) => Promise<TimeTrackerState>
          update: (id: string, input: TimeSessionInput) => Promise<TimeTrackerState>
          delete: (id: string) => Promise<TimeTrackerState>
        }
      }
      statuses: {
        list: () => Promise<TaskStatusDefinition[]>
        reset: () => Promise<TaskStatusDefinition[]>
        save: (input: TaskStatusInput, previousName?: string) => Promise<TaskStatusDefinition[]>
        delete: (name: string, replacement: string) => Promise<TaskStatusDefinition[]>
      }
      tags: {
        list: () => Promise<Tag[]>
        save: (input: TagInput, id?: string) => Promise<Tag[]>
        delete: (id: string) => Promise<Tag[]>
      }
    }
  }
}
