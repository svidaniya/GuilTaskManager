import { request, HttpError, setProfileContext, profileContext } from './client'
import type { Profile } from '../../../shared/profile'
import type { BoardContent } from '../../../shared/board'
import type { BackupDiff, BackupEntry, BackupResult, BackupStatus } from '../../../shared/backup'
import type { ReminderTask } from '../../../shared/taskReminders'
import { GENERAL_WORKSPACE_ID } from '../../../shared/workspace'
import type {
  WorkspaceDeleteResult,
  WorkspaceInput,
  WorkspaceList,
  WorkspaceSelection,
  WorkspaceSummary
} from '../../../shared/workspace'
import type { ProfileImportResult, ProfileJson } from '../../../shared/profileSync'
import type {
  SyncActionResult,
  SyncCommitResult,
  SyncPullPreview,
  SyncPullResult,
  SyncStatus,
  SyncApiProbe,
  SyncTokenResponse
} from '../../../shared/sync'
import type {
  Task,
  CreateTaskInput,
  UpdateTaskInput,
  TaskStatusDefinition,
  TaskStatusInput,
  Tag,
  TagInput,
  TaskTemplate,
  TaskTemplateContent,
  SaveTaskTemplateInput,
  TaskRoutine,
  TimeTrackerState,
  TimeSession,
  TimeSessionInput
} from '../../../shared/task'
import { tr } from '../../../shared/i18n'

const key = encodeURIComponent
type SyncStatusListener = (profileId: string | null, status: SyncStatus) => void
const syncStatusListeners = new Set<SyncStatusListener>()
let pendingSyncStatus: { profileId: string | null; promise: Promise<SyncStatus> } | null = null

function syncStatus(): Promise<SyncStatus> {
  const profileId = profileContext()
  if (pendingSyncStatus?.profileId === profileId) return pendingSyncStatus.promise
  const promise = value<SyncStatus>('/sync/status')
    .then((status) => {
      for (const listener of syncStatusListeners) listener(profileId, status)
      return status
    })
    .finally(() => {
      if (pendingSyncStatus?.promise === promise) pendingSyncStatus = null
    })
  pendingSyncStatus = { profileId, promise }
  return promise
}
async function value<T>(path: string, options?: RequestInit): Promise<T> {
  return (await request<{ data: T }>(path, options)).data
}
function send(method: string, body?: unknown): RequestInit {
  return { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }
}
async function remove(path: string): Promise<boolean> {
  try {
    await value(path, send('DELETE'))
    return true
  } catch (error) {
    if (error instanceof HttpError && error.status === 404) return false
    throw error
  }
}

export const data = {
  boards: {
    taskIds: (): Promise<string[]> => value('/tasks/boards'),
    get: (taskId: string): Promise<BoardContent> => value(`/tasks/${key(taskId)}/board`),
    save: (taskId: string, content: BoardContent): Promise<BoardContent> =>
      value(`/tasks/${key(taskId)}/board`, send('PUT', content))
  },
  profiles: {
    selected: (): Promise<Profile | null> => value('/profiles/selected'),
    list: (): Promise<Profile[]> => value('/profiles'),
    save: (input: { name: string; avatar: string | null }, id?: string): Promise<Profile> =>
      value(id ? `/profiles/${key(id)}` : '/profiles', send(id ? 'PUT' : 'POST', input)),
    activate: async (id: string): Promise<Profile> => {
      const profile = await value<Profile>(`/profiles/${key(id)}/activate`, send('POST'))
      setProfileContext(profile.id)
      return profile
    },
    leave: async (): Promise<void> => {
      await value('/profiles/leave', send('POST'))
      setProfileContext(null)
    },
    delete: async (id: string): Promise<void> => {
      await value(`/profiles/${key(id)}`, send('DELETE'))
      if (profileContext() === id) setProfileContext(null)
    },
    databasePath: (id: string): Promise<string | null> =>
      value(`/profiles/${key(id)}/database-path`),
    deleteAllTasks: (id: string): Promise<number> =>
      value(`/profiles/${key(id)}/tasks`, send('DELETE'))
  },
  profile: {
    exportJson: (): Promise<ProfileJson> => value('/profile/export'),
    importJson: (content: string): Promise<ProfileImportResult> =>
      value('/profile/import', { method: 'POST', body: content })
  },
  backup: {
    status: (): Promise<BackupStatus> => value('/backup/status'),
    run: (): Promise<BackupResult> => value('/backup/run', send('POST')),
    history: (): Promise<BackupEntry[]> => value('/backup/history'),
    delete: (id: string): Promise<boolean> => value(`/backup/history/${key(id)}`, send('DELETE')),
    deleteAll: (): Promise<boolean> => value('/backup/history', send('DELETE')),
    diff: (id: string): Promise<BackupDiff> => value(`/backup/history/${key(id)}/diff`),
    restore: (id: string): Promise<ProfileImportResult> =>
      value(`/backup/history/${key(id)}/restore`, send('POST'))
  },
  sync: {
    testApi: (apiUrl: string): Promise<SyncApiProbe> =>
      value('/sync/test-api', send('POST', { apiUrl })),
    status: syncStatus,
    onStatusChange: (listener: SyncStatusListener): (() => void) => {
      syncStatusListeners.add(listener)
      return () => {
        syncStatusListeners.delete(listener)
      }
    },
    createToken: (): Promise<SyncTokenResponse> => value('/sync/token', send('POST')),
    attachToken: (token: string): Promise<SyncActionResult> =>
      value('/sync/token', send('PUT', { token })),
    detachToken: (): Promise<SyncActionResult> => value('/sync/token', send('DELETE')),
    deleteRemoteToken: (): Promise<SyncActionResult> => value('/sync/token/remote', send('DELETE')),
    revealToken: (): Promise<SyncTokenResponse> => value('/sync/token'),
    commit: (): Promise<SyncCommitResult> => value('/sync/commit', send('POST')),
    previewPull: (): Promise<SyncPullPreview> => value('/sync/pull/preview', send('POST')),
    pull: (): Promise<SyncPullResult> => value('/sync/pull', send('POST'))
  },
  workspaces: {
    list: (): Promise<WorkspaceList> => value('/workspaces'),
    create: (input: WorkspaceInput): Promise<WorkspaceSummary> =>
      value('/workspaces', send('POST', input)),
    update: (id: string, input: Partial<WorkspaceInput>): Promise<WorkspaceSummary> =>
      value(`/workspaces/${key(id)}`, send('PUT', input)),
    delete: (id: string): Promise<WorkspaceDeleteResult> =>
      value(`/workspaces/${key(id)}`, send('DELETE')),
    setActive: (workspaceId: string): Promise<WorkspaceSelection> =>
      value('/workspaces/active', send('PUT', { workspaceId }))
  },
  storage: {
    get: async (id: string): Promise<unknown | null> => {
      const settings = await value<{ value: unknown }[]>(`/settings?key=${key(id)}`)
      return settings[0]?.value ?? null
    },
    set: async (id: string, input: unknown): Promise<void> => {
      await value(`/settings/${key(id)}/value`, send('PUT', { value: input }))
    },
    remove: (id: string): Promise<boolean> => remove(`/settings/${key(id)}`)
  },
  tasks: {
    // Phase 04 replaces these defaults with the active workspace.
    list: (workspaceId = GENERAL_WORKSPACE_ID): Promise<Task[]> =>
      value(`/workspaces/${key(workspaceId)}/tasks`),
    /** O que a tela de tarefas mostra: no Geral, as tarefas de todos os workspaces. */
    listView: (workspaceId: string): Promise<Task[]> =>
      value(
        workspaceId === GENERAL_WORKSPACE_ID
          ? '/tasks/all'
          : `/workspaces/${key(workspaceId)}/tasks`
      ),
    listForReminders: (): Promise<ReminderTask[]> => value('/tasks/reminders'),
    getLocation: (id: string): Promise<{ id: string; workspaceId: string }> =>
      value(`/tasks/${key(id)}`),
    create: (input: CreateTaskInput, workspaceId = GENERAL_WORKSPACE_ID): Promise<Task> =>
      value(`/workspaces/${key(workspaceId)}/tasks`, send('POST', input)),
    update: (id: string, input: UpdateTaskInput): Promise<Task> => {
      const { status, ...fields } = input
      return value(
        `/workspace/tasks/${key(id)}`,
        send('PUT', { ...fields, ...(status === undefined ? {} : { statusName: status }) })
      )
    },
    move: (id: string, workspaceId: string): Promise<Task> =>
      value(`/workspace/tasks/${key(id)}/workspace`, send('PATCH', { workspaceId })),
    setStatus: (id: string, statusName: string): Promise<Task> =>
      value(`/workspace/tasks/${key(id)}`, send('PUT', { statusName })),
    complete: (id: string): Promise<Task> =>
      value(`/workspace/tasks/${key(id)}/done`, send('PATCH')),
    reopen: (id: string): Promise<Task> =>
      value(`/workspace/tasks/${key(id)}/pending`, send('PATCH')),
    cancel: async (id: string): Promise<Task> => {
      const status = (await data.statuses.list()).find((item) => item.isCancelled)
      if (!status) throw new Error(tr('data.oStatusDeCancelamentoNao'))
      return data.tasks.setStatus(id, status.name)
    },
    delete: (id: string): Promise<boolean> => remove(`/tasks/${key(id)}`)
  },
  tags: {
    list: (): Promise<Tag[]> => value('/tags'),
    save: async (input: TagInput, id?: string): Promise<Tag[]> => {
      await value(id ? `/tags/${key(id)}` : '/tags', send(id ? 'PUT' : 'POST', input))
      return data.tags.list()
    },
    delete: async (id: string): Promise<Tag[]> => {
      await remove(`/tags/${key(id)}`)
      return data.tags.list()
    }
  },
  statuses: {
    list: (): Promise<TaskStatusDefinition[]> => value('/task-statuses'),
    save: async (input: TaskStatusInput, previous?: string): Promise<TaskStatusDefinition[]> => {
      await value(
        previous ? `/task-statuses/${key(previous)}` : '/task-statuses',
        send(previous ? 'PUT' : 'POST', input)
      )
      return data.statuses.list()
    },
    delete: async (name: string, replacement: string): Promise<TaskStatusDefinition[]> => {
      await value(`/task-statuses/${key(name)}?replacement=${key(replacement)}`, send('DELETE'))
      return data.statuses.list()
    },
    reset: (): Promise<TaskStatusDefinition[]> => value('/task-statuses/reset', send('POST'))
  },
  tracker: {
    get: (): Promise<TimeTrackerState> => value('/tracker'),
    start: (id: string): Promise<TimeTrackerState> =>
      value(`/tracker/${key(id)}/start`, send('POST')),
    pause: (id: string, endedAt?: string): Promise<TimeTrackerState> =>
      value(`/tracker/${key(id)}/pause`, send('POST', endedAt ? { endedAt } : {})),
    reset: (id: string): Promise<TimeTrackerState> => value(`/tracker/${key(id)}`, send('DELETE')),
    sessions: {
      list: async (id: string): Promise<TimeSession[]> =>
        (
          await value<{ id: string; taskId: string; startedAt: string; endedAt: string | null }[]>(
            `/time-entries?taskId=${key(id)}`
          )
        )
          .filter((item) => item.endedAt !== null)
          .map((item) => ({
            ...item,
            endedAt: item.endedAt!,
            durationSeconds: Math.round(
              (Date.parse(item.endedAt!) - Date.parse(item.startedAt)) / 1000
            )
          })),
      create: async (id: string, input: TimeSessionInput): Promise<TimeTrackerState> => {
        await value('/time-entries', send('POST', { taskId: id, ...input }))
        return data.tracker.get()
      },
      update: async (id: string, input: TimeSessionInput): Promise<TimeTrackerState> => {
        await value(`/time-entries/${key(id)}`, send('PUT', input))
        return data.tracker.get()
      },
      delete: async (id: string): Promise<TimeTrackerState> => {
        await value(`/time-entries/${key(id)}`, send('DELETE'))
        return data.tracker.get()
      }
    }
  },
  templates: {
    list: (): Promise<TaskTemplate[]> => value('/task-templates'),
    save: (input: SaveTaskTemplateInput, id?: string): Promise<TaskTemplate> =>
      value(
        id ? `/task-templates/${key(id)}` : '/task-templates',
        send(id ? 'PUT' : 'POST', { name: input.name, ...input.content })
      ),
    duplicate: (id: string): Promise<TaskTemplate> =>
      value(`/task-templates/${key(id)}/duplicate`, send('POST')),
    delete: (id: string): Promise<boolean> => remove(`/task-templates/${key(id)}`),
    createTask: (content: TaskTemplateContent, workspaceId = GENERAL_WORKSPACE_ID): Promise<Task> =>
      value('/task-templates/instantiate', send('POST', { ...content, workspaceId }))
  },
  routines: {
    list: (): Promise<TaskRoutine[]> => value('/task-routines'),
    save: (
      routine: Omit<TaskRoutine, 'workspaceId'> & { workspaceId?: string }
    ): Promise<TaskRoutine> => {
      const {
        id,
        workspaceId,
        name,
        icon,
        description,
        startsAt,
        endsAt,
        runImmediately,
        status,
        items,
        pausedItemStates,
        setupPending
      } = routine
      return value(
        '/task-routines/save',
        send('POST', {
          id,
          ...(workspaceId === undefined ? {} : { workspaceId }),
          name,
          icon,
          description,
          startsAt,
          endsAt,
          runImmediately,
          status,
          items,
          pausedItemStates,
          setupPending
        })
      )
    },
    delete: (id: string): Promise<boolean> => remove(`/task-routines/${key(id)}`),
    setPaused: (id: string, paused: boolean, itemId?: string): Promise<TaskRoutine> =>
      value(`/task-routines/${key(id)}/paused`, send('PATCH', { paused, itemId }))
  }
}
