import { mkdir, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { profileExportPath, type ApiConfig } from '../config/api'
import * as settingsModel from '../models/appSetting.model'
import type { AppSetting } from '../models/appSetting.model'
import * as profileSyncModel from '../models/profileSync.model'
import * as profilesModel from '../models/profile.model'
import * as executionsModel from '../models/routineExecution.model'
import * as routinesModel from '../models/taskRoutine.model'
import * as statusesModel from '../models/taskStatus.model'
import * as tagsModel from '../models/tag.model'
import * as tasksModel from '../models/task.model'
import * as taskTagsModel from '../models/taskTag.model'
import * as templatesModel from '../models/taskTemplate.model'
import * as adjustmentsModel from '../models/timeAdjustment.model'
import * as entriesModel from '../models/timeEntry.model'
import * as workspacesModel from '../models/workspace.model'
import {
  MAX_PROFILE_NAME_LENGTH,
  MAX_WORKSPACE_DESCRIPTION_LENGTH,
  MAX_WORKSPACE_NAME_LENGTH,
  MAX_ROUTINE_DESCRIPTION_LENGTH,
  MAX_ROUTINE_NAME_LENGTH,
  MAX_SCHEDULE_DAY_OFFSET,
  MAX_SCHEDULE_ELAPSED_MINUTES,
  MAX_TASK_DESCRIPTION_LENGTH,
  MAX_TASK_TITLE_LENGTH,
  MAX_TEMPLATE_NAME_LENGTH,
  MAX_TEMPLATE_SUBTASKS
} from '../shared/config'
import { ApiError, requireRecord } from '../shared/apiError'
import { PREFERENCES_KEY, validatePreferences, DEFAULT_PREFERENCES } from '../shared/preferences'
import { SYNC_STATE_KEY } from '../shared/sync'
import {
  PROFILE_JSON_FORMAT_VERSION,
  GENERAL_WORKSPACE_TIMESTAMP,
  type ProfileImportResult,
  type ProfileJson,
  type ProfileWorkspace,
  type ProfileRoutine,
  type ProfileRoutineExecution,
  type ProfileTag,
  type ProfileTask,
  type ProfileTaskStatus,
  type ProfileTaskTag,
  type ProfileTaskTemplate,
  type ProfileTimeAdjustment,
  type ProfileTimeEntry
} from '../shared/profileSync'
import type { JsonValue } from '../shared/api'
import {
  ACTIVE_WORKSPACE_SETTING_KEY,
  GENERAL_WORKSPACE,
  GENERAL_WORKSPACE_ID,
  workspaceIcons,
  type WorkspaceIcon
} from '../shared/workspace'
import {
  routineFrequencies,
  routineFrequencyUnits,
  routineItemStatuses,
  routineStatuses,
  taskPriorities,
  type RoutineItem,
  type RoutineItemStatus,
  type TaskTemplateContent
} from '../shared/task'

let config: ApiConfig

export function configure(value: ApiConfig): void {
  config = value
}

export async function buildProfileJson(): Promise<ProfileJson> {
  const [
    workspaces,
    taskStatuses,
    tags,
    tasks,
    taskTags,
    timeEntries,
    timeAdjustments,
    taskTemplates,
    routines,
    routineExecutions,
    settings
  ] = await Promise.all([
    workspacesModel.findAll(),
    statusesModel.findAll(),
    tagsModel.findAll(),
    tasksModel.findAll(),
    taskTagsModel.findAll(),
    entriesModel.findAll(),
    adjustmentsModel.findAll(),
    templatesModel.findAll(),
    routinesModel.findAll(),
    executionsModel.findAll(),
    settingsModel.findAll()
  ])
  const profile = requireRecord(profilesModel.selected())
  const document = {
    formatVersion: PROFILE_JSON_FORMAT_VERSION,
    exportedAt: new Date().toISOString(),
    appVersion: config.appVersion,
    profile: { name: profile.name },
    settings: settingsForExport(settings),
    workspaces: workspaces.map((workspace) =>
      workspace.isDefault
        ? {
            ...workspace,
            createdAt: GENERAL_WORKSPACE_TIMESTAMP,
            updatedAt: GENERAL_WORKSPACE_TIMESTAMP
          }
        : workspace
    ),
    taskStatuses,
    tags,
    tasks,
    taskTags,
    timeEntries,
    timeAdjustments,
    taskTemplates,
    routines,
    routineExecutions
  }
  // Serialize once so the returned object is exactly the document written to the file.
  return JSON.parse(JSON.stringify(document)) as ProfileJson
}

function comparisonSettings(settings: Record<string, JsonValue>): Record<string, JsonValue> {
  const result: Record<string, JsonValue> = {}
  for (const [key, value] of Object.entries(settings)) {
    // Local synchronization metadata does not belong to the profile JSON.
    if (key === SYNC_STATE_KEY) continue
    if (key === PREFERENCES_KEY && isRecord(value)) {
      const preferences = { ...value }
      delete preferences.workspaceMusicCustomUrl
      delete preferences.workspaceMusicCustomName
      delete preferences.workspaceBackgroundImages
      delete preferences.workspaceBackgroundImageIndex
      // The API route is installation-specific and must remain local.
      delete preferences.syncApiUrl
      delete preferences.syncEnabled
      result[key] = preferences as JsonValue
    } else {
      result[key] = value
    }
  }
  return result
}

function settingsForExport(settings: AppSetting[]): Record<string, JsonValue> {
  const record: Record<string, JsonValue> = {}
  for (const setting of settings) record[setting.key] = setting.value as JsonValue
  return comparisonSettings(record)
}

export async function exportProfile(): Promise<ProfileJson> {
  const json = await buildProfileJson()
  const path = profileExportPath(config)
  await mkdir(dirname(path), { recursive: true })
  await writeFile(`${path}.tmp`, JSON.stringify(json, null, 2), 'utf8')
  await rename(`${path}.tmp`, path)
  return json
}

async function prepareProfileImport(
  value: unknown
): Promise<{ json: ProfileJson; settings: Record<string, JsonValue> }> {
  const json = validateProfileJson(value)
  const settings = await mergedSettings(json.settings)
  return { json, settings }
}

// Same validation and merge rules as a real import, without writing to the database.
export async function previewProfileJson(value: unknown): Promise<ProfileJson> {
  const { json, settings } = await prepareProfileImport(value)
  return { ...json, settings: comparisonSettings(settings) }
}

export async function applyProfileJson(value: unknown): Promise<ProfileImportResult> {
  const { json, settings } = await prepareProfileImport(value)
  await profileSyncModel.replaceAll({ ...json, settings })
  return {
    workspaces: json.workspaces.length,
    taskStatuses: json.taskStatuses.length,
    tags: json.tags.length,
    tasks: json.tasks.length,
    taskTags: json.taskTags.length,
    timeEntries: json.timeEntries.length,
    timeAdjustments: json.timeAdjustments.length,
    taskTemplates: json.taskTemplates.length,
    routines: json.routines.length,
    routineExecutions: json.routineExecutions.length,
    settings: Object.keys(json.settings).length
  }
}

async function mergedSettings(
  incoming: Record<string, JsonValue>
): Promise<Record<string, JsonValue>> {
  const result: Record<string, JsonValue> = {}
  let localPreferences: unknown
  let localSyncState: JsonValue | undefined
  for (const setting of await settingsModel.findAll()) {
    result[setting.key] = setting.value as JsonValue
    if (setting.key === PREFERENCES_KEY) localPreferences = setting.value
    if (setting.key === SYNC_STATE_KEY) localSyncState = setting.value as JsonValue
  }
  Object.assign(result, incoming)
  // Synchronization timestamps and the API route are local; never import them.
  if (localSyncState === undefined) delete result[SYNC_STATE_KEY]
  else result[SYNC_STATE_KEY] = localSyncState
  // File-dependent preferences do not travel in the JSON; keep the local ones on import.
  if (PREFERENCES_KEY in incoming) {
    const local = isRecord(localPreferences) ? localPreferences : {}
    const merged = {
      ...local,
      ...(isRecord(incoming[PREFERENCES_KEY]) ? incoming[PREFERENCES_KEY] : {}),
      syncApiUrl:
        typeof local.syncApiUrl === 'string' ? local.syncApiUrl : DEFAULT_PREFERENCES.syncApiUrl,
      syncEnabled:
        typeof local.syncEnabled === 'boolean' ? local.syncEnabled : DEFAULT_PREFERENCES.syncEnabled
    }
    try {
      result[PREFERENCES_KEY] = validatePreferences(merged) as unknown as JsonValue
    } catch (error) {
      throw new ApiError(
        400,
        'VALIDATION_ERROR',
        error instanceof Error ? error.message : 'Preferências inválidas.'
      )
    }
  }
  return result
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function invalid(message: string): never {
  throw new ApiError(400, 'VALIDATION_ERROR', message)
}

function asRecord(value: unknown, message: string): Record<string, unknown> {
  if (!isRecord(value)) invalid(message)
  return value
}

function asList(value: unknown, message: string): unknown[] {
  if (!Array.isArray(value)) invalid(message)
  return value
}

function onlyKeys(value: Record<string, unknown>, keys: readonly string[], where: string): void {
  for (const key of Object.keys(value))
    if (!keys.includes(key)) invalid(`Campo não permitido em ${where}: ${key}.`)
}

function asText(value: unknown, max: number, message: string, allowEmpty = false): string {
  if (typeof value !== 'string' || value.length > max || (!allowEmpty && !value.trim()))
    invalid(message)
  return value
}

function asBoolean(value: unknown, message: string): boolean {
  if (typeof value !== 'boolean') invalid(message)
  return value
}

function asInteger(value: unknown, min: number, max: number, message: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max)
    invalid(message)
  return value
}

function asUuid(value: unknown, message: string): string {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value))
    invalid(message)
  return value
}

function asWorkspaceId(value: unknown, message: string): string {
  if (value === GENERAL_WORKSPACE_ID) return GENERAL_WORKSPACE_ID
  return asUuid(value, message)
}

function asColor(value: unknown, message: string): string {
  if (typeof value !== 'string' || !/^#[0-9a-f]{6}$/i.test(value)) invalid(message)
  return value
}

function asClock(value: unknown, message: string): string {
  if (typeof value !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) invalid(message)
  return value
}

function asDate(value: unknown, message: string): string {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-]\d{2}:[0-5]\d)$/.test(
      value
    ) ||
    !Number.isFinite(Date.parse(value))
  )
    invalid(message)
  const day = new Date(`${value.slice(0, 10)}T00:00:00Z`)
  if (!Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== value.slice(0, 10))
    invalid(message)
  return value
}

function asNullableDate(value: unknown, message: string): string | null {
  return value === null ? null : asDate(value, message)
}

function asNullableText(value: unknown, max: number, message: string): string | null {
  return value === null ? null : asText(value, max, message, true)
}

function asNullableUuid(value: unknown, message: string): string | null {
  return value === null ? null : asUuid(value, message)
}

function asNullableInteger(
  value: unknown,
  min: number,
  max: number,
  message: string
): number | null {
  return value === null ? null : asInteger(value, min, max, message)
}

function asChoice<T extends string>(value: unknown, options: readonly T[], message: string): T {
  if (typeof value !== 'string' || !options.includes(value as T)) invalid(message)
  return value as T
}

function asNullableChoice<T extends string>(
  value: unknown,
  options: readonly T[],
  message: string
): T | null {
  return value === null ? null : asChoice(value, options, message)
}

const MAX_INT = 2147483647
// Mirrors the limits used by the tag and task-status controllers.
const MAX_STATUS_NAME_LENGTH = 40
const MAX_TAG_NAME_LENGTH = 40

const PREFERENCE_KEYS = [
  'workspaceMusicEffects',
  'theme',
  'primaryColor',
  'customPrimaryColors',
  'density',
  'reduceMotion',
  'uiSoundsEnabled',
  'uiSoundsVolume',
  'workspaceMusicEnabled',
  'workspaceMusicVolume',
  'workspaceBackgroundOpacity',
  'workspaceBackgroundBlur',
  'workspaceBackgroundScope',
  'humanDateLabels',
  'humanDateRange',
  'initialView',
  'taskOrganization',
  'taskReminders',
  'priorities'
] as const

const ROOT_KEYS = [
  'formatVersion',
  'exportedAt',
  'appVersion',
  'profile',
  'settings',
  'taskStatuses',
  'tags',
  'tasks',
  'taskTags',
  'timeEntries',
  'timeAdjustments',
  'taskTemplates',
  'routines',
  'routineExecutions'
] as const
const ROOT_KEYS_V2 = [...ROOT_KEYS, 'workspaces'] as const

const WORKSPACE_KEYS = [
  'id',
  'name',
  'icon',
  'description',
  'isDefault',
  'createdAt',
  'updatedAt'
] as const
const STATUS_KEYS = [
  'name',
  'color',
  'position',
  'isInitial',
  'isCompleted',
  'isCancelled'
] as const
const TAG_KEYS = ['id', 'name', 'color'] as const
const TASK_KEYS = [
  'id',
  'title',
  'statusName',
  'position',
  'createdAt',
  'updatedAt',
  'description',
  'startAt',
  'dueAt',
  'estimatedSeconds',
  'priority',
  'completedAt',
  'completeWhenSubtasksComplete',
  'parentTaskId'
] as const
const TASK_KEYS_V2 = [...TASK_KEYS, 'workspaceId'] as const
const TASK_TAG_KEYS = ['taskId', 'tagId'] as const
const TIME_ENTRY_KEYS = ['id', 'taskId', 'startedAt', 'endedAt'] as const
const TIME_ADJUSTMENT_KEYS = ['id', 'taskId', 'seconds', 'createdAt'] as const
const TEMPLATE_KEYS = [
  'id',
  'name',
  'title',
  'description',
  'priority',
  'estimatedSeconds',
  'tagIds',
  'subtasks',
  'startScheduleMode',
  'startDayOffset',
  'startFixedTime',
  'startElapsedMinutes',
  'dueScheduleMode',
  'dueDayOffset',
  'dueFixedTime',
  'dueElapsedMinutes',
  'createdAt',
  'updatedAt'
] as const
const ROUTINE_KEYS = [
  'id',
  'name',
  'icon',
  'description',
  'startsAt',
  'endsAt',
  'runImmediately',
  'status',
  'items',
  'pausedItemStates',
  'setupPending',
  'updatedAt'
] as const
const ROUTINE_KEYS_V2 = [...ROUTINE_KEYS, 'workspaceId'] as const
const ROUTINE_ITEM_KEYS = [
  'id',
  'content',
  'frequency',
  'interval',
  'unit',
  'weekdays',
  'dailyTime',
  'taskStartTime',
  'taskDueTime',
  'status',
  'nextRunAt',
  'addedAt'
] as const
const CONTENT_KEYS = [
  'title',
  'description',
  'priority',
  'estimatedSeconds',
  'tagIds',
  'subtasks',
  'startScheduleMode',
  'startDayOffset',
  'startFixedTime',
  'startElapsedMinutes',
  'dueScheduleMode',
  'dueDayOffset',
  'dueFixedTime',
  'dueElapsedMinutes'
] as const
const ROUTINE_EXECUTION_KEYS = ['itemId', 'occurrenceAt', 'taskId', 'error', 'completedAt'] as const

function validateStatuses(value: unknown): ProfileTaskStatus[] {
  const items = asList(value, 'A lista "taskStatuses" é obrigatória.')
  const names = new Set<string>()
  const roles = { isInitial: 0, isCompleted: 0, isCancelled: 0 }
  const statuses = items.map((raw, index) => {
    const item = asRecord(raw, `Status ${index + 1} inválido.`)
    onlyKeys(item, STATUS_KEYS, `taskStatuses[${index}]`)
    const name = asText(
      item.name,
      MAX_STATUS_NAME_LENGTH,
      'O nome do status deve ter entre 1 e 40 caracteres.'
    )
    if (names.has(name)) invalid(`O status "${name}" aparece mais de uma vez.`)
    names.add(name)
    const status: ProfileTaskStatus = {
      name,
      color: asColor(item.color, 'A cor do status deve usar o formato HEX com seis dígitos.'),
      position: asInteger(item.position, 0, MAX_INT, 'A posição do status é inválida.'),
      isInitial: asBoolean(item.isInitial, 'O campo isInitial do status é inválido.'),
      isCompleted: asBoolean(item.isCompleted, 'O campo isCompleted do status é inválido.'),
      isCancelled: asBoolean(item.isCancelled, 'O campo isCancelled do status é inválido.')
    }
    if (status.isInitial) roles.isInitial += 1
    if (status.isCompleted) roles.isCompleted += 1
    if (status.isCancelled) roles.isCancelled += 1
    return status
  })
  if (!statuses.length) invalid('O JSON precisa conter ao menos um status.')
  if (roles.isInitial !== 1 || roles.isCompleted !== 1 || roles.isCancelled !== 1)
    invalid('O JSON deve ter exatamente um status inicial, um de conclusão e um de cancelamento.')
  return statuses
}

function validateWorkspaces(value: unknown): ProfileWorkspace[] {
  const ids = new Set<string>()
  const names = new Set<string>()
  const workspaces = asList(value, 'A lista "workspaces" é obrigatória.').map((raw, index) => {
    const item = asRecord(raw, `Workspace ${index + 1} inválido.`)
    onlyKeys(item, WORKSPACE_KEYS, `workspaces[${index}]`)
    const id = asWorkspaceId(item.id, 'Identificador de workspace inválido.')
    if (ids.has(id)) invalid(`O workspace ${id} aparece mais de uma vez.`)
    ids.add(id)
    const name = asText(item.name, MAX_WORKSPACE_NAME_LENGTH, 'O nome do workspace é inválido.')
    const normalizedName = name.toLocaleLowerCase('pt-BR')
    if (names.has(normalizedName)) invalid(`O workspace "${name}" aparece mais de uma vez.`)
    names.add(normalizedName)
    const icon = asChoice(
      item.icon,
      workspaceIcons,
      'O ícone do workspace é inválido.'
    ) as WorkspaceIcon
    const description = asText(
      item.description,
      MAX_WORKSPACE_DESCRIPTION_LENGTH,
      'A descrição do workspace é inválida.',
      true
    )
    const isDefault = asBoolean(item.isDefault, 'O campo isDefault do workspace é inválido.')
    const createdAt = asDate(item.createdAt, 'A data de criação do workspace é inválida.')
    const updatedAt = asDate(item.updatedAt, 'A data de atualização do workspace é inválida.')
    if (id === GENERAL_WORKSPACE_ID) {
      if (
        !isDefault ||
        name !== GENERAL_WORKSPACE.name ||
        icon !== GENERAL_WORKSPACE.icon ||
        description !== GENERAL_WORKSPACE.description
      )
        invalid('O workspace Geral deve manter os dados padrão do GuiL.')
      return {
        id,
        name: GENERAL_WORKSPACE.name,
        icon,
        description: GENERAL_WORKSPACE.description,
        isDefault: true,
        createdAt: GENERAL_WORKSPACE_TIMESTAMP,
        updatedAt: GENERAL_WORKSPACE_TIMESTAMP
      }
    }
    if (isDefault) invalid('Apenas o workspace Geral pode ser padrão.')
    if (normalizedName === GENERAL_WORKSPACE.name.toLocaleLowerCase('pt-BR'))
      invalid('O nome "Geral" é reservado para o workspace padrão.')
    return { id, name, icon, description, isDefault: false, createdAt, updatedAt }
  })
  if (!workspaces.some((workspace) => workspace.id === GENERAL_WORKSPACE_ID))
    invalid('O JSON precisa conter o workspace Geral.')
  return workspaces
}

function validateTags(value: unknown): ProfileTag[] {
  const ids = new Set<string>()
  const names = new Set<string>()
  return asList(value, 'A lista "tags" é obrigatória.').map((raw, index) => {
    const item = asRecord(raw, `Tag ${index + 1} inválida.`)
    onlyKeys(item, TAG_KEYS, `tags[${index}]`)
    const id = asUuid(item.id, 'Identificador de tag inválido.')
    if (ids.has(id)) invalid(`A tag ${id} aparece mais de uma vez.`)
    ids.add(id)
    const name = asText(
      item.name,
      MAX_TAG_NAME_LENGTH,
      'O nome da tag deve ter entre 1 e 40 caracteres.'
    )
    const normalized = name.toLocaleLowerCase('pt-BR')
    if (names.has(normalized)) invalid(`A tag "${name}" aparece mais de uma vez.`)
    names.add(normalized)
    return {
      id,
      name,
      color: asColor(item.color, 'A cor da tag deve usar o formato HEX com seis dígitos.')
    }
  })
}

function validateTasks(
  value: unknown,
  statusNames: Set<string>,
  workspaceIds?: Set<string>
): ProfileTask[] {
  const ids = new Set<string>()
  const tasks = asList(value, 'A lista "tasks" é obrigatória.').map((raw, index) => {
    const item = asRecord(raw, `Tarefa ${index + 1} inválida.`)
    onlyKeys(item, workspaceIds ? TASK_KEYS_V2 : TASK_KEYS, `tasks[${index}]`)
    const id = asUuid(item.id, 'Identificador de tarefa inválido.')
    if (ids.has(id)) invalid(`A tarefa ${id} aparece mais de uma vez.`)
    ids.add(id)
    const workspaceId = workspaceIds
      ? asWorkspaceId(item.workspaceId, 'O workspace da tarefa é inválido.')
      : GENERAL_WORKSPACE_ID
    if (workspaceIds && !workspaceIds.has(workspaceId))
      invalid(`A tarefa ${index + 1} referencia um workspace inexistente.`)
    const statusName = asText(
      item.statusName,
      MAX_STATUS_NAME_LENGTH,
      'O status da tarefa é inválido.'
    )
    if (!statusNames.has(statusName))
      invalid(`A tarefa ${index + 1} usa o status desconhecido "${statusName}".`)
    const startAt = asNullableDate(item.startAt, 'A data de início da tarefa é inválida.')
    const dueAt = asNullableDate(item.dueAt, 'O prazo da tarefa é inválido.')
    if (startAt !== null && dueAt !== null && Date.parse(dueAt) < Date.parse(startAt))
      invalid('O término da tarefa deve ser posterior ou igual ao início.')
    return {
      id,
      workspaceId,
      title: asText(item.title, MAX_TASK_TITLE_LENGTH, 'O título da tarefa é inválido.'),
      statusName,
      position: asInteger(item.position, 0, MAX_INT, 'A posição da tarefa é inválida.'),
      createdAt: asDate(item.createdAt, 'A data de criação da tarefa é inválida.'),
      updatedAt: asDate(item.updatedAt, 'A data de atualização da tarefa é inválida.'),
      description: asText(
        item.description,
        MAX_TASK_DESCRIPTION_LENGTH,
        'A descrição da tarefa é inválida.',
        true
      ),
      startAt,
      dueAt,
      estimatedSeconds: asNullableInteger(
        item.estimatedSeconds,
        0,
        MAX_INT,
        'O tempo estimado da tarefa é inválido.'
      ),
      priority: asNullableChoice(
        item.priority,
        taskPriorities,
        'A prioridade da tarefa é inválida.'
      ),
      completedAt: asNullableDate(item.completedAt, 'A data de conclusão da tarefa é inválida.'),
      completeWhenSubtasksComplete: asBoolean(
        item.completeWhenSubtasksComplete,
        'A opção de conclusão por subtarefas é inválida.'
      ),
      parentTaskId: asNullableUuid(item.parentTaskId, 'A tarefa pai é inválida.')
    }
  })
  for (const task of tasks) {
    if (task.parentTaskId === null) continue
    if (task.parentTaskId === task.id) invalid('Uma tarefa não pode ser subtarefa dela mesma.')
    const parent = tasks.find((candidate) => candidate.id === task.parentTaskId)
    if (!parent) invalid(`A tarefa ${task.id} referencia uma tarefa pai inexistente.`)
    if (parent.parentTaskId !== null) invalid('Subtarefas não podem conter subtarefas.')
    if (parent.workspaceId !== task.workspaceId)
      invalid('A subtarefa deve pertencer ao mesmo workspace da tarefa pai.')
  }
  return tasks
}

function validateTaskTags(
  value: unknown,
  taskIds: Set<string>,
  tagIds: Set<string>
): ProfileTaskTag[] {
  const pairs = new Set<string>()
  return asList(value, 'A lista "taskTags" é obrigatória.').map((raw, index) => {
    const item = asRecord(raw, `Vínculo ${index + 1} inválido.`)
    onlyKeys(item, TASK_TAG_KEYS, `taskTags[${index}]`)
    const taskId = asUuid(item.taskId, 'Identificador de tarefa do vínculo inválido.')
    const tagId = asUuid(item.tagId, 'Identificador de tag do vínculo inválido.')
    if (!taskIds.has(taskId)) invalid(`O vínculo ${index + 1} referencia uma tarefa inexistente.`)
    if (!tagIds.has(tagId)) invalid(`O vínculo ${index + 1} referencia uma tag inexistente.`)
    const pair = `${taskId}/${tagId}`
    if (pairs.has(pair)) invalid('Um mesmo vínculo entre tarefa e tag aparece mais de uma vez.')
    pairs.add(pair)
    return { taskId, tagId }
  })
}

function validateTimeEntries(value: unknown, taskIds: Set<string>): ProfileTimeEntry[] {
  const ids = new Set<string>()
  return asList(value, 'A lista "timeEntries" é obrigatória.').map((raw, index) => {
    const item = asRecord(raw, `Sessão de tempo ${index + 1} inválida.`)
    onlyKeys(item, TIME_ENTRY_KEYS, `timeEntries[${index}]`)
    const id = asUuid(item.id, 'Identificador de sessão de tempo inválido.')
    if (ids.has(id)) invalid(`A sessão de tempo ${id} aparece mais de uma vez.`)
    ids.add(id)
    const taskId = asUuid(item.taskId, 'Tarefa da sessão de tempo inválida.')
    if (!taskIds.has(taskId))
      invalid(`A sessão de tempo ${index + 1} referencia uma tarefa inexistente.`)
    return {
      id,
      taskId,
      startedAt: asDate(item.startedAt, 'O início da sessão de tempo é inválido.'),
      endedAt: asNullableDate(item.endedAt, 'O fim da sessão de tempo é inválido.')
    }
  })
}

function validateTimeAdjustments(value: unknown, taskIds: Set<string>): ProfileTimeAdjustment[] {
  const ids = new Set<string>()
  return asList(value, 'A lista "timeAdjustments" é obrigatória.').map((raw, index) => {
    const item = asRecord(raw, `Ajuste de tempo ${index + 1} inválido.`)
    onlyKeys(item, TIME_ADJUSTMENT_KEYS, `timeAdjustments[${index}]`)
    const id = asUuid(item.id, 'Identificador de ajuste de tempo inválido.')
    if (ids.has(id)) invalid(`O ajuste de tempo ${id} aparece mais de uma vez.`)
    ids.add(id)
    const taskId = asUuid(item.taskId, 'Tarefa do ajuste de tempo inválida.')
    if (!taskIds.has(taskId))
      invalid(`O ajuste de tempo ${index + 1} referencia uma tarefa inexistente.`)
    return {
      id,
      taskId,
      seconds: asInteger(
        item.seconds,
        -2147483648,
        MAX_INT,
        'Os segundos do ajuste de tempo são inválidos.'
      ),
      createdAt: asDate(item.createdAt, 'A data do ajuste de tempo é inválida.')
    }
  })
}

function asNullableClock(value: unknown, message: string): string | null {
  return value === null ? null : asClock(value, message)
}

function validateTagIdList(value: unknown, tagIds: Set<string>, message: string): string[] {
  const ids = asList(value, message).map((tagId) => asUuid(tagId, 'Identificador de tag inválido.'))
  if (new Set(ids).size !== ids.length) invalid('Não repita tags.')
  for (const id of ids) if (!tagIds.has(id)) invalid('Uma tag referenciada não existe no JSON.')
  return ids
}

function validateSubtasks(value: unknown): TaskTemplateContent['subtasks'] {
  const items = asList(value, 'As subtarefas devem ser uma lista.')
  if (items.length > MAX_TEMPLATE_SUBTASKS)
    invalid(`Informe até ${MAX_TEMPLATE_SUBTASKS} subtarefas.`)
  return items.map((raw, index) => {
    const item = asRecord(raw, `Subtarefa ${index + 1} inválida.`)
    onlyKeys(item, ['title'], `subtasks[${index}]`)
    return {
      title: asText(item.title, MAX_TASK_TITLE_LENGTH, 'O título da subtarefa é inválido.')
    }
  })
}

function contentFields(
  item: Record<string, unknown>,
  tagIds: Set<string>,
  where: string
): TaskTemplateContent {
  return {
    title: asText(item.title, MAX_TASK_TITLE_LENGTH, `O título ${where} é inválido.`),
    description: asText(
      item.description,
      MAX_TASK_DESCRIPTION_LENGTH,
      `A descrição ${where} é inválida.`,
      true
    ),
    priority: asNullableChoice(item.priority, taskPriorities, `A prioridade ${where} é inválida.`),
    estimatedSeconds: asNullableInteger(
      item.estimatedSeconds,
      0,
      MAX_INT,
      `O tempo estimado ${where} é inválido.`
    ),
    tagIds: validateTagIdList(item.tagIds, tagIds, `As tags ${where} devem ser uma lista.`),
    subtasks: validateSubtasks(item.subtasks),
    startScheduleMode: asNullableChoice(
      item.startScheduleMode,
      ['fixed', 'after'] as const,
      `O modo de início ${where} é inválido.`
    ),
    startDayOffset: asNullableInteger(
      item.startDayOffset,
      0,
      MAX_SCHEDULE_DAY_OFFSET,
      `O deslocamento de dias do início ${where} é inválido.`
    ),
    startFixedTime: asNullableClock(
      item.startFixedTime,
      `O horário fixo de início ${where} é inválido.`
    ),
    startElapsedMinutes: asNullableInteger(
      item.startElapsedMinutes,
      0,
      MAX_SCHEDULE_ELAPSED_MINUTES,
      `Os minutos decorridos do início ${where} são inválidos.`
    ),
    dueScheduleMode: asNullableChoice(
      item.dueScheduleMode,
      ['fixed', 'after'] as const,
      `O modo de prazo ${where} é inválido.`
    ),
    dueDayOffset: asNullableInteger(
      item.dueDayOffset,
      0,
      MAX_SCHEDULE_DAY_OFFSET,
      `O deslocamento de dias do prazo ${where} é inválido.`
    ),
    dueFixedTime: asNullableClock(
      item.dueFixedTime,
      `O horário fixo de prazo ${where} é inválido.`
    ),
    dueElapsedMinutes: asNullableInteger(
      item.dueElapsedMinutes,
      0,
      MAX_SCHEDULE_ELAPSED_MINUTES,
      `Os minutos decorridos do prazo ${where} são inválidos.`
    )
  }
}

function validateContent(value: unknown, tagIds: Set<string>, where: string): TaskTemplateContent {
  const content = asRecord(value, `O conteúdo ${where} é inválido.`)
  onlyKeys(content, CONTENT_KEYS, where)
  return contentFields(content, tagIds, where)
}

function validateTaskTemplates(value: unknown, tagIds: Set<string>): ProfileTaskTemplate[] {
  const ids = new Set<string>()
  const names = new Set<string>()
  return asList(value, 'A lista "taskTemplates" é obrigatória.').map((raw, index) => {
    const item = asRecord(raw, `Modelo ${index + 1} inválido.`)
    onlyKeys(item, TEMPLATE_KEYS, `taskTemplates[${index}]`)
    const id = asUuid(item.id, 'Identificador de modelo inválido.')
    if (ids.has(id)) invalid(`O modelo ${id} aparece mais de uma vez.`)
    ids.add(id)
    const name = asText(
      item.name,
      MAX_TEMPLATE_NAME_LENGTH,
      'O nome do modelo deve ter entre 1 e 200 caracteres.'
    )
    const normalized = name.toLocaleLowerCase('pt-BR')
    if (names.has(normalized)) invalid(`O modelo "${name}" aparece mais de uma vez.`)
    names.add(normalized)
    return {
      id,
      name,
      ...contentFields(item, tagIds, `do modelo ${index + 1}`),
      createdAt: asDate(item.createdAt, 'A data de criação do modelo é inválida.'),
      updatedAt: asDate(item.updatedAt, 'A data de atualização do modelo é inválida.')
    }
  })
}

function validateRoutineItems(value: unknown, tagIds: Set<string>, where: string): RoutineItem[] {
  return asList(value, `Os itens ${where} devem ser uma lista.`).map((raw, index) => {
    const item = asRecord(raw, `Item ${index + 1} ${where} inválido.`)
    onlyKeys(item, ROUTINE_ITEM_KEYS, `${where} (item ${index + 1})`)
    const taskStartTime = item.taskStartTime
    const taskDueTime = item.taskDueTime
    return {
      id: asUuid(item.id, 'Identificador de item de rotina inválido.'),
      content: validateContent(item.content, tagIds, `${where} (item ${index + 1})`),
      frequency: asChoice(item.frequency, routineFrequencies, 'A frequência do item é inválida.'),
      interval: asInteger(item.interval, 1, MAX_INT, 'O intervalo do item é inválido.'),
      unit: asChoice(item.unit, routineFrequencyUnits, 'A unidade do item é inválida.'),
      weekdays: asList(item.weekdays, 'Os dias da semana do item devem ser uma lista.').map((day) =>
        asInteger(day, 0, 6, 'Os dias da semana do item são inválidos.')
      ),
      dailyTime: asClock(item.dailyTime, 'O horário diário do item é inválido.'),
      ...(taskStartTime === undefined
        ? {}
        : { taskStartTime: asClock(taskStartTime, 'O horário de início do item é inválido.') }),
      ...(taskDueTime === undefined
        ? {}
        : { taskDueTime: asClock(taskDueTime, 'O horário de prazo do item é inválido.') }),
      status: asChoice(item.status, routineItemStatuses, 'O estado do item é inválido.'),
      nextRunAt: asNullableDate(item.nextRunAt, 'A próxima execução do item é inválida.'),
      addedAt: asDate(item.addedAt, 'A data de inclusão do item é inválida.')
    }
  })
}

function validateRoutines(
  value: unknown,
  tagIds: Set<string>,
  workspaceIds?: Set<string>
): { routines: ProfileRoutine[]; itemIds: Set<string> } {
  const ids = new Set<string>()
  const itemIds = new Set<string>()
  const routines = asList(value, 'A lista "routines" é obrigatória.').map((raw, index) => {
    const item = asRecord(raw, `Rotina ${index + 1} inválida.`)
    onlyKeys(item, workspaceIds ? ROUTINE_KEYS_V2 : ROUTINE_KEYS, `routines[${index}]`)
    const id = asUuid(item.id, 'Identificador de rotina inválido.')
    if (ids.has(id)) invalid(`A rotina ${id} aparece mais de uma vez.`)
    ids.add(id)
    const workspaceId = workspaceIds
      ? asWorkspaceId(item.workspaceId, 'O workspace da rotina é inválido.')
      : GENERAL_WORKSPACE_ID
    if (workspaceIds && !workspaceIds.has(workspaceId))
      invalid(`A rotina ${index + 1} referencia um workspace inexistente.`)
    const items = validateRoutineItems(item.items, tagIds, `da rotina ${index + 1}`)
    for (const routineItem of items) {
      if (itemIds.has(routineItem.id))
        invalid(`O item ${routineItem.id} aparece em mais de uma rotina.`)
      itemIds.add(routineItem.id)
    }
    const paused = asRecord(item.pausedItemStates, 'Os estados de pausa da rotina são inválidos.')
    const pausedItemStates: Record<string, RoutineItemStatus> = {}
    for (const [itemId, status] of Object.entries(paused)) {
      const cleanId = asUuid(itemId, 'Identificador de item pausado inválido.')
      if (!items.some((routineItem) => routineItem.id === cleanId))
        invalid(`A pausa referencia o item inexistente ${cleanId}.`)
      pausedItemStates[cleanId] = asChoice(
        status,
        routineItemStatuses,
        'O estado de pausa do item é inválido.'
      )
    }
    const startsAt = asDate(item.startsAt, 'O início da rotina é inválido.')
    const endsAt = asNullableDate(item.endsAt, 'O término da rotina é inválido.')
    if (endsAt !== null && Date.parse(endsAt) < Date.parse(startsAt))
      invalid('O término da rotina deve ser posterior ou igual ao início.')
    return {
      id,
      workspaceId,
      name: asText(
        item.name,
        MAX_ROUTINE_NAME_LENGTH,
        'O nome da rotina deve ter entre 1 e 200 caracteres.'
      ),
      icon: asNullableText(item.icon, 100, 'O ícone da rotina é inválido.'),
      description: asText(
        item.description,
        MAX_ROUTINE_DESCRIPTION_LENGTH,
        'A descrição da rotina é inválida.',
        true
      ),
      startsAt,
      endsAt,
      runImmediately: asBoolean(item.runImmediately, 'A opção de execução imediata é inválida.'),
      status: asChoice(item.status, routineStatuses, 'O estado da rotina é inválido.'),
      items,
      pausedItemStates,
      setupPending: asBoolean(item.setupPending, 'A opção de configuração pendente é inválida.'),
      updatedAt: asDate(item.updatedAt, 'A data de atualização da rotina é inválida.')
    }
  })
  return { routines, itemIds }
}

function validateRoutineExecutions(
  value: unknown,
  taskIds: Set<string>,
  itemIds: Set<string>
): ProfileRoutineExecution[] {
  const keys = new Set<string>()
  return asList(value, 'A lista "routineExecutions" é obrigatória.').map((raw, index) => {
    const item = asRecord(raw, `Execução de rotina ${index + 1} inválida.`)
    onlyKeys(item, ROUTINE_EXECUTION_KEYS, `routineExecutions[${index}]`)
    const itemId = asUuid(item.itemId, 'Identificador de item da execução inválido.')
    if (!itemIds.has(itemId))
      invalid(`A execução ${index + 1} referencia um item de rotina inexistente.`)
    const occurrenceAt = asDate(item.occurrenceAt, 'A ocorrência da execução é inválida.')
    const key = `${itemId}/${occurrenceAt}`
    if (keys.has(key)) invalid('A mesma execução de rotina aparece mais de uma vez.')
    keys.add(key)
    const taskId = asNullableUuid(item.taskId, 'A tarefa da execução é inválida.')
    if (taskId !== null && !taskIds.has(taskId))
      invalid(`A execução ${index + 1} referencia uma tarefa inexistente.`)
    return {
      itemId,
      occurrenceAt,
      taskId,
      error: asNullableText(
        item.error,
        MAX_TASK_DESCRIPTION_LENGTH,
        'O erro da execução é inválido.'
      ),
      completedAt: asNullableDate(item.completedAt, 'A conclusão da execução é inválida.')
    }
  })
}

function validateSettings(value: unknown): Record<string, JsonValue> {
  const settings = asRecord(value, 'O campo "settings" deve ser um objeto.')
  const result: Record<string, JsonValue> = {}
  for (const [key, raw] of Object.entries(settings)) {
    asText(key, 200, 'A chave de uma configuração é inválida.')
    if (key === PREFERENCES_KEY) {
      const preferences = asRecord(raw, 'As preferências do perfil são inválidas.')
      onlyKeys(preferences, PREFERENCE_KEYS, 'settings["app.preferences"]')
      try {
        validatePreferences(preferences)
      } catch (error) {
        invalid(error instanceof Error ? error.message : 'Preferências inválidas.')
      }
      // Keep the received object as-is: the import merges the local file-dependent fields later.
      result[key] = preferences as JsonValue
    } else {
      result[key] = raw as JsonValue
    }
  }
  return result
}

function normalizeActiveWorkspace(
  settings: Record<string, JsonValue>,
  workspaces: ProfileWorkspace[]
): Record<string, JsonValue> {
  if (!(ACTIVE_WORKSPACE_SETTING_KEY in settings)) return settings
  const activeId = settings[ACTIVE_WORKSPACE_SETTING_KEY]
  if (typeof activeId === 'string' && workspaces.some((workspace) => workspace.id === activeId))
    return settings
  return { ...settings, [ACTIVE_WORKSPACE_SETTING_KEY]: GENERAL_WORKSPACE_ID }
}

function validateProfileJsonVersion(root: Record<string, unknown>, version: 1 | 2): ProfileJson {
  const v2 = version === 2
  onlyKeys(root, v2 ? ROOT_KEYS_V2 : ROOT_KEYS, 'JSON do perfil')
  const profile = asRecord(root.profile, 'O campo "profile" deve ser um objeto.')
  onlyKeys(profile, ['name'], 'profile')
  const exportedAt = asDate(root.exportedAt, 'A data de exportação é inválida.')
  const workspaces: ProfileWorkspace[] = v2
    ? validateWorkspaces(root.workspaces)
    : [
        {
          id: GENERAL_WORKSPACE_ID,
          name: GENERAL_WORKSPACE.name,
          icon: GENERAL_WORKSPACE.icon,
          description: GENERAL_WORKSPACE.description,
          isDefault: true,
          createdAt: GENERAL_WORKSPACE_TIMESTAMP,
          updatedAt: GENERAL_WORKSPACE_TIMESTAMP
        }
      ]
  const workspaceIds = v2 ? new Set(workspaces.map((workspace) => workspace.id)) : undefined
  const settings = normalizeActiveWorkspace(validateSettings(root.settings), workspaces)
  const taskStatuses = validateStatuses(root.taskStatuses)
  const tags = validateTags(root.tags)
  const tagIds = new Set(tags.map((tag) => tag.id))
  const tasks = validateTasks(
    root.tasks,
    new Set(taskStatuses.map((status) => status.name)),
    workspaceIds
  )
  const taskIds = new Set(tasks.map((task) => task.id))
  const taskTags = validateTaskTags(root.taskTags, taskIds, tagIds)
  const timeEntries = validateTimeEntries(root.timeEntries, taskIds)
  const timeAdjustments = validateTimeAdjustments(root.timeAdjustments, taskIds)
  const taskTemplates = validateTaskTemplates(root.taskTemplates, tagIds)
  const { routines, itemIds } = validateRoutines(root.routines, tagIds, workspaceIds)
  const routineExecutions = validateRoutineExecutions(root.routineExecutions, taskIds, itemIds)
  return {
    formatVersion: PROFILE_JSON_FORMAT_VERSION,
    exportedAt,
    appVersion: asText(root.appVersion, 40, 'A versão do aplicativo no JSON é inválida.'),
    profile: {
      name: asText(
        profile.name,
        MAX_PROFILE_NAME_LENGTH,
        'O nome do perfil deve ter entre 1 e 40 caracteres.'
      )
    },
    settings,
    workspaces,
    taskStatuses,
    tags,
    tasks,
    taskTags,
    timeEntries,
    timeAdjustments,
    taskTemplates,
    routines,
    routineExecutions
  }
}

export function validateProfileJson(value: unknown): ProfileJson {
  const root = asRecord(value, 'Envie o JSON do perfil no corpo da requisição.')
  const version = root.formatVersion
  if (version !== 1 && version !== 2)
    throw new ApiError(
      400,
      'UNSUPPORTED_FORMAT_VERSION',
      `Formato de JSON incompatível (recebido ${String(version)}, esperado 1 ou 2).`
    )
  return validateProfileJsonVersion(root, version)
}
