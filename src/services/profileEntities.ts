import type { Prisma } from '../prisma/generated/client'
import { database } from '../models/database'
import { jsonInput } from '../models/json'
import * as workspacesModel from '../models/workspace.model'
import * as statusesModel from '../models/taskStatus.model'
import * as tagsModel from '../models/tag.model'
import * as tasksModel from '../models/task.model'
import * as taskTagsModel from '../models/taskTag.model'
import * as boardsModel from '../models/taskBoard.model'
import * as entriesModel from '../models/timeEntry.model'
import * as adjustmentsModel from '../models/timeAdjustment.model'
import * as templatesModel from '../models/taskTemplate.model'
import * as routinesModel from '../models/taskRoutine.model'
import * as executionsModel from '../models/routineExecution.model'
import {
  GENERAL_WORKSPACE_TIMESTAMP,
  type ProfileJson,
  type ProfileRoutine,
  type ProfileTask,
  type ProfileTaskBoard
} from '../shared/profileSync'
import {
  PROFILE_ENTITIES,
  type ProfileEntityKey,
  type ProfileEntityMeta
} from '../shared/profileEntities'
import {
  validateRoutineExecutions,
  validateRoutines,
  validateStatuses,
  validateTags,
  validateTaskBoards,
  validateTaskTags,
  validateTaskTemplates,
  validateTasks,
  validateTimeAdjustments,
  validateTimeEntries,
  validateWorkspaces
} from './profileValidation'
import { tr } from '../shared/i18n'

export interface ProfileDiffLabelHelpers {
  taskReference: (taskId: string) => string
  tagReference: (tagId: string) => string
  routineItemTitle: (itemId: string) => string
  shortId: (value: string) => string
}

interface ProfileEntityCodec {
  key: ProfileEntityKey
  dependsOn: readonly ProfileEntityKey[]
  exportRows: () => Promise<unknown[]>
  validate: (value: unknown, context: Partial<ProfileJson>) => unknown[]
  apply: (rows: unknown[]) => Promise<void>
  clear: () => Promise<void>
  diffId: (item: unknown) => string
  diffLabel: (item: unknown, helpers: ProfileDiffLabelHelpers) => string
}

export interface ProfileEntityDescriptor extends ProfileEntityCodec {
  label: string
  meta: ProfileEntityMeta
}

const codecs: Record<ProfileEntityKey, ProfileEntityCodec> = {
  workspaces: {
    key: 'workspaces',
    dependsOn: [],
    exportRows: async () =>
      (await workspacesModel.findAll()).map((workspace) =>
        workspace.isDefault
          ? {
              ...workspace,
              createdAt: GENERAL_WORKSPACE_TIMESTAMP,
              updatedAt: GENERAL_WORKSPACE_TIMESTAMP
            }
          : workspace
      ),
    validate: (value) => validateWorkspaces(value),
    apply: async (rows) => {
      await database().workspace.createMany({ data: rows as Prisma.WorkspaceCreateManyInput[] })
    },
    clear: async () => {
      await database().workspace.deleteMany()
    },
    diffId: (item) => (item as { id: string }).id,
    diffLabel: (item) => (item as { name: string }).name
  },
  taskStatuses: {
    key: 'taskStatuses',
    dependsOn: [],
    exportRows: async () => statusesModel.findAll(),
    validate: (value) => validateStatuses(value),
    apply: async (rows) => {
      await database().taskStatus.createMany({ data: rows as Prisma.TaskStatusCreateManyInput[] })
    },
    clear: async () => {
      await database().taskStatus.deleteMany()
    },
    diffId: (item) => (item as { name: string }).name,
    diffLabel: (item) => (item as { name: string }).name
  },
  tags: {
    key: 'tags',
    dependsOn: [],
    exportRows: async () => tagsModel.findAll(),
    validate: (value) => validateTags(value),
    apply: async (rows) => {
      await database().tag.createMany({ data: rows as Prisma.TagCreateManyInput[] })
    },
    clear: async () => {
      await database().tag.deleteMany()
    },
    diffId: (item) => (item as { id: string }).id,
    diffLabel: (item) => (item as { name: string }).name
  },
  tasks: {
    key: 'tasks',
    dependsOn: ['workspaces', 'taskStatuses'],
    exportRows: async () => tasksModel.findAll(),
    validate: (value, context) =>
      validateTasks(
        value,
        new Set((context.taskStatuses ?? []).map((status) => status.name)),
        new Set((context.workspaces ?? []).map((workspace) => workspace.id))
      ),
    apply: async (rows) => {
      const tasks = rows as Prisma.TaskCreateManyInput[]
      // Parent tasks must exist before their subtasks because parentTaskId is a foreign key.
      await database().task.createMany({ data: tasks.filter((task) => task.parentTaskId === null) })
      await database().task.createMany({ data: tasks.filter((task) => task.parentTaskId !== null) })
    },
    clear: async () => {
      await database().task.deleteMany()
    },
    diffId: (item) => (item as { id: string }).id,
    diffLabel: (item) => {
      const task = item as Pick<ProfileTask, 'title' | 'parentTaskId'>
      return task.parentTaskId ? `${task.title} (subtarefa)` : task.title
    }
  },
  taskBoards: {
    key: 'taskBoards',
    dependsOn: ['tasks'],
    exportRows: async () => boardsModel.findAll(),
    validate: (value, context) =>
      validateTaskBoards(value, new Set((context.tasks ?? []).map((task) => task.id))),
    apply: async (rows) => {
      const boards = rows as ProfileTaskBoard[]
      await database().taskBoard.createMany({
        data: boards.map(({ content, ...board }) => ({ ...board, content: jsonInput(content) }))
      })
    },
    clear: async () => {
      await database().taskBoard.deleteMany()
    },
    diffId: (item) => (item as { taskId: string }).taskId,
    diffLabel: (item, helpers) =>
      tr('profileEntities.muralDe', {
        v: helpers.taskReference((item as { taskId: string }).taskId)
      })
  },
  taskTags: {
    key: 'taskTags',
    dependsOn: ['tasks', 'tags'],
    exportRows: async () => taskTagsModel.findAll(),
    validate: (value, context) =>
      validateTaskTags(
        value,
        new Set((context.tasks ?? []).map((task) => task.id)),
        new Set((context.tags ?? []).map((tag) => tag.id))
      ),
    apply: async (rows) => {
      await database().taskTag.createMany({ data: rows as Prisma.TaskTagCreateManyInput[] })
    },
    clear: async () => {
      await database().taskTag.deleteMany()
    },
    diffId: (item) => {
      const link = item as { taskId: string; tagId: string }
      return `${link.taskId}/${link.tagId}`
    },
    diffLabel: (item, helpers) => {
      const link = item as { taskId: string; tagId: string }
      return `${helpers.taskReference(link.taskId)} ↔ ${helpers.tagReference(link.tagId)}`
    }
  },
  timeEntries: {
    key: 'timeEntries',
    dependsOn: ['tasks'],
    exportRows: async () => entriesModel.findAll(),
    validate: (value, context) =>
      validateTimeEntries(value, new Set((context.tasks ?? []).map((task) => task.id))),
    apply: async (rows) => {
      await database().timeEntry.createMany({ data: rows as Prisma.TimeEntryCreateManyInput[] })
    },
    clear: async () => {
      await database().timeEntry.deleteMany()
    },
    diffId: (item) => (item as { id: string }).id,
    diffLabel: (item, helpers) => {
      const entry = item as { taskId: string; startedAt: string }
      return tr('profileEntities.tempoEm', {
        v: helpers.taskReference(entry.taskId),
        v2: entry.startedAt.slice(0, 10)
      })
    }
  },
  timeAdjustments: {
    key: 'timeAdjustments',
    dependsOn: ['tasks'],
    exportRows: async () => adjustmentsModel.findAll(),
    validate: (value, context) =>
      validateTimeAdjustments(value, new Set((context.tasks ?? []).map((task) => task.id))),
    apply: async (rows) => {
      await database().timeAdjustment.createMany({
        data: rows as Prisma.TimeAdjustmentCreateManyInput[]
      })
    },
    clear: async () => {
      await database().timeAdjustment.deleteMany()
    },
    diffId: (item) => (item as { id: string }).id,
    diffLabel: (item, helpers) => {
      const adjustment = item as { taskId: string; seconds: number }
      return tr('profileEntities.ajusteEmS', {
        v: helpers.taskReference(adjustment.taskId),
        seconds: adjustment.seconds
      })
    }
  },
  taskTemplates: {
    key: 'taskTemplates',
    dependsOn: ['tags'],
    exportRows: async () =>
      (await templatesModel.findAll()).map(({ board, ...template }) =>
        board ? { ...template, board } : template
      ),
    validate: (value, context) =>
      validateTaskTemplates(value, new Set((context.tags ?? []).map((tag) => tag.id))),
    apply: async (rows) => {
      const templates = rows as unknown as (Omit<
        Prisma.TaskTemplateCreateManyInput,
        'tagIds' | 'subtasks'
      > & { tagIds: unknown; subtasks: unknown; board?: unknown })[]
      await database().taskTemplate.createMany({
        data: templates.map(({ tagIds, subtasks, board, ...template }) => ({
          ...template,
          tagIds: jsonInput(tagIds),
          subtasks: jsonInput(subtasks),
          ...(board ? { board: jsonInput(board) } : {})
        }))
      })
    },
    clear: async () => {
      await database().taskTemplate.deleteMany()
    },
    diffId: (item) => (item as { id: string }).id,
    diffLabel: (item) => (item as { name: string }).name
  },
  routines: {
    key: 'routines',
    dependsOn: ['workspaces', 'tags'],
    exportRows: async () => routinesModel.findAll(),
    validate: (value, context) =>
      validateRoutines(
        value,
        new Set((context.tags ?? []).map((tag) => tag.id)),
        new Set((context.workspaces ?? []).map((workspace) => workspace.id))
      ).routines,
    apply: async (rows) => {
      const routines = rows as unknown as (Omit<
        Prisma.TaskRoutineCreateManyInput,
        'items' | 'pausedItemStates'
      > & { items: unknown; pausedItemStates: unknown })[]
      await database().taskRoutine.createMany({
        data: routines.map(({ items, pausedItemStates, ...routine }) => ({
          ...routine,
          items: jsonInput(items),
          pausedItemStates: jsonInput(pausedItemStates)
        }))
      })
    },
    clear: async () => {
      await database().taskRoutine.deleteMany()
    },
    diffId: (item) => (item as { id: string }).id,
    diffLabel: (item) => (item as Pick<ProfileRoutine, 'name'>).name
  },
  routineExecutions: {
    key: 'routineExecutions',
    dependsOn: ['routines', 'tasks'],
    exportRows: async () => executionsModel.findAll(),
    validate: (value, context) =>
      validateRoutineExecutions(
        value,
        new Set((context.tasks ?? []).map((task) => task.id)),
        new Set((context.routines ?? []).flatMap((routine) => routine.items.map((item) => item.id)))
      ),
    apply: async (rows) => {
      await database().routineExecution.createMany({
        data: rows as Prisma.RoutineExecutionCreateManyInput[]
      })
    },
    clear: async () => {
      await database().routineExecution.deleteMany()
    },
    diffId: (item) => {
      const execution = item as { itemId: string; occurrenceAt: string }
      return `${execution.itemId}/${execution.occurrenceAt}`
    },
    diffLabel: (item, helpers) => {
      const execution = item as { itemId: string; occurrenceAt: string }
      return `${helpers.routineItemTitle(execution.itemId)} (${execution.occurrenceAt.slice(0, 10)})`
    }
  }
}

export const profileEntities: readonly ProfileEntityDescriptor[] = PROFILE_ENTITIES.map((meta) => ({
  ...codecs[meta.key],
  label: meta.diffLabel,
  meta
}))

const orderedKeys = new Set<ProfileEntityKey>()
for (const entity of profileEntities) {
  for (const dependency of entity.dependsOn) {
    if (!orderedKeys.has(dependency))
      throw new Error(
        tr('profileEntities.entidadePrecisaVirDepoisDa', { key: entity.key, dependency })
      )
  }
  orderedKeys.add(entity.key)
}
