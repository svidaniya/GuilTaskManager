import {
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
import { ApiError } from '../shared/apiError'
import { PREFERENCES_KEY, validatePreferences } from '../shared/preferences'
import {
  GENERAL_WORKSPACE,
  GENERAL_WORKSPACE_ID,
  workspaceIcons,
  type WorkspaceIcon
} from '../shared/workspace'
import {
  GENERAL_WORKSPACE_TIMESTAMP,
  type ProfileRoutine,
  ProfileRoutineExecution,
  ProfileTag,
  ProfileTask,
  ProfileTaskBoard,
  ProfileTaskStatus,
  ProfileTaskTag,
  ProfileTaskTemplate,
  ProfileTimeAdjustment,
  ProfileTimeEntry,
  ProfileWorkspace
} from '../shared/profileSync'
import type { JsonValue } from '../shared/api'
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
import { validateBoardContent } from '../shared/board'
import { tr } from '../shared/i18n'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function invalid(message: string): never {
  throw new ApiError(400, 'VALIDATION_ERROR', message)
}

export function asRecord(value: unknown, message: string): Record<string, unknown> {
  if (!isRecord(value)) invalid(message)
  return value
}

function asList(value: unknown, message: string): unknown[] {
  if (!Array.isArray(value)) invalid(message)
  return value
}

export function onlyKeys(
  value: Record<string, unknown>,
  keys: readonly string[],
  where: string
): void {
  for (const key of Object.keys(value))
    if (!keys.includes(key)) invalid(tr('profileValidation.campoNaoPermitidoEm', { where, key }))
}

export function asText(value: unknown, max: number, message: string, allowEmpty = false): string {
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

export function asDate(value: unknown, message: string): string {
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
  'customCursor',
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

export const ROOT_KEYS = [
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
export const ROOT_KEYS_V2 = [...ROOT_KEYS, 'workspaces'] as const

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
export const TASK_KEYS = [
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
export const TASK_KEYS_V2 = [...TASK_KEYS, 'workspaceId'] as const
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
  'board',
  'createdAt',
  'updatedAt'
] as const
export const ROUTINE_KEYS = [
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
export const ROUTINE_KEYS_V2 = [...ROUTINE_KEYS, 'workspaceId'] as const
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
  'dueElapsedMinutes',
  'board'
] as const
export const ROUTINE_EXECUTION_KEYS = [
  'itemId',
  'occurrenceAt',
  'taskId',
  'error',
  'completedAt'
] as const

export function validateStatuses(value: unknown): ProfileTaskStatus[] {
  const items = asList(value, tr('profileValidation.aListaTaskstatusesEObrigatoria'))
  const names = new Set<string>()
  const roles = { isInitial: 0, isCompleted: 0, isCancelled: 0 }
  const statuses = items.map((raw, index) => {
    const item = asRecord(raw, tr('profileValidation.statusInvalido', { v: index + 1 }))
    onlyKeys(item, STATUS_KEYS, `taskStatuses[${index}]`)
    const name = asText(
      item.name,
      MAX_STATUS_NAME_LENGTH,
      tr('profileValidation.oNomeDoStatusDeve')
    )
    if (names.has(name)) invalid(tr('profileValidation.oStatusApareceMaisDe', { name }))
    names.add(name)
    const status: ProfileTaskStatus = {
      name,
      color: asColor(item.color, tr('profileValidation.aCorDoStatusDeve')),
      position: asInteger(item.position, 0, MAX_INT, tr('profileValidation.aPosicaoDoStatusE')),
      isInitial: asBoolean(item.isInitial, tr('profileValidation.oCampoIsinitialDoStatus')),
      isCompleted: asBoolean(item.isCompleted, tr('profileValidation.oCampoIscompletedDoStatus')),
      isCancelled: asBoolean(item.isCancelled, tr('profileValidation.oCampoIscancelledDoStatus'))
    }
    if (status.isInitial) roles.isInitial += 1
    if (status.isCompleted) roles.isCompleted += 1
    if (status.isCancelled) roles.isCancelled += 1
    return status
  })
  if (!statuses.length) invalid(tr('profileValidation.oJsonPrecisaConterAo'))
  if (roles.isInitial !== 1 || roles.isCompleted !== 1 || roles.isCancelled !== 1)
    invalid(tr('profileValidation.oJsonDeveTerExatamente'))
  return statuses
}

export function validateWorkspaces(value: unknown): ProfileWorkspace[] {
  const ids = new Set<string>()
  const names = new Set<string>()
  const workspaces = asList(value, tr('profileValidation.aListaWorkspacesEObrigatoria')).map(
    (raw, index) => {
      const item = asRecord(raw, tr('profileValidation.workspaceInvalido', { v: index + 1 }))
      onlyKeys(item, WORKSPACE_KEYS, `workspaces[${index}]`)
      const id = asWorkspaceId(item.id, tr('profileValidation.identificadorDeWorkspaceInvalido'))
      if (ids.has(id)) invalid(tr('profileValidation.oWorkspaceApareceMaisDe', { id }))
      ids.add(id)
      const name = asText(
        item.name,
        MAX_WORKSPACE_NAME_LENGTH,
        tr('profileValidation.oNomeDoWorkspaceE')
      )
      const normalizedName = name.toLocaleLowerCase('pt-BR')
      if (names.has(normalizedName))
        invalid(tr('profileValidation.oWorkspaceApareceMaisDe2', { name }))
      names.add(normalizedName)
      const icon = asChoice(
        item.icon,
        workspaceIcons,
        tr('profileValidation.oIconeDoWorkspaceE')
      ) as WorkspaceIcon
      const description = asText(
        item.description,
        MAX_WORKSPACE_DESCRIPTION_LENGTH,
        tr('profileValidation.aDescricaoDoWorkspaceE'),
        true
      )
      const isDefault = asBoolean(
        item.isDefault,
        tr('profileValidation.oCampoIsdefaultDoWorkspace')
      )
      const createdAt = asDate(item.createdAt, tr('profileValidation.aDataDeCriacaoDo'))
      const updatedAt = asDate(item.updatedAt, tr('profileValidation.aDataDeAtualizacaoDo'))
      if (id === GENERAL_WORKSPACE_ID) {
        if (
          !isDefault ||
          name !== GENERAL_WORKSPACE.name ||
          icon !== GENERAL_WORKSPACE.icon ||
          description !== GENERAL_WORKSPACE.description
        )
          invalid(tr('profileValidation.oWorkspaceGeralDeveManter'))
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
      if (isDefault) invalid(tr('profileValidation.apenasOWorkspaceGeralPode'))
      if (normalizedName === GENERAL_WORKSPACE.name.toLocaleLowerCase('pt-BR'))
        invalid(tr('profileValidation.oNomeGeralEReservado'))
      return { id, name, icon, description, isDefault: false, createdAt, updatedAt }
    }
  )
  if (!workspaces.some((workspace) => workspace.id === GENERAL_WORKSPACE_ID))
    invalid(tr('profileValidation.oJsonPrecisaConterO'))
  return workspaces
}

export function validateTags(value: unknown): ProfileTag[] {
  const ids = new Set<string>()
  const names = new Set<string>()
  return asList(value, tr('profileValidation.aListaTagsEObrigatoria')).map((raw, index) => {
    const item = asRecord(raw, tr('profileValidation.tagInvalida', { v: index + 1 }))
    onlyKeys(item, TAG_KEYS, `tags[${index}]`)
    const id = asUuid(item.id, tr('profileValidation.identificadorDeTagInvalido'))
    if (ids.has(id)) invalid(tr('profileValidation.aTagApareceMaisDe', { id }))
    ids.add(id)
    const name = asText(item.name, MAX_TAG_NAME_LENGTH, tr('profileValidation.oNomeDaTagDeve'))
    const normalized = name.toLocaleLowerCase('pt-BR')
    if (names.has(normalized)) invalid(tr('profileValidation.aTagApareceMaisDe2', { name }))
    names.add(normalized)
    return {
      id,
      name,
      color: asColor(item.color, tr('profileValidation.aCorDaTagDeve'))
    }
  })
}

export function validateTasks(
  value: unknown,
  statusNames: Set<string>,
  workspaceIds?: Set<string>
): ProfileTask[] {
  const ids = new Set<string>()
  const tasks = asList(value, tr('profileValidation.aListaTasksEObrigatoria')).map((raw, index) => {
    const item = asRecord(raw, tr('profileValidation.tarefaInvalida', { v: index + 1 }))
    onlyKeys(item, workspaceIds ? TASK_KEYS_V2 : TASK_KEYS, `tasks[${index}]`)
    const id = asUuid(item.id, tr('profileValidation.identificadorDeTarefaInvalido'))
    if (ids.has(id)) invalid(tr('profileValidation.aTarefaApareceMaisDe', { id }))
    ids.add(id)
    const workspaceId = workspaceIds
      ? asWorkspaceId(item.workspaceId, tr('profileValidation.oWorkspaceDaTarefaE'))
      : GENERAL_WORKSPACE_ID
    if (workspaceIds && !workspaceIds.has(workspaceId))
      invalid(tr('profileValidation.aTarefaReferenciaUmWorkspace', { v: index + 1 }))
    const statusName = asText(
      item.statusName,
      MAX_STATUS_NAME_LENGTH,
      tr('profileValidation.oStatusDaTarefaE')
    )
    if (!statusNames.has(statusName))
      invalid(tr('profileValidation.aTarefaUsaOStatus', { v: index + 1, statusName }))
    const startAt = asNullableDate(item.startAt, tr('profileValidation.aDataDeInicioDa'))
    const dueAt = asNullableDate(item.dueAt, tr('profileValidation.oPrazoDaTarefaE'))
    if (startAt !== null && dueAt !== null && Date.parse(dueAt) < Date.parse(startAt))
      invalid(tr('profileValidation.oTerminoDaTarefaDeve'))
    return {
      id,
      workspaceId,
      title: asText(item.title, MAX_TASK_TITLE_LENGTH, tr('profileValidation.oTituloDaTarefaE')),
      statusName,
      position: asInteger(item.position, 0, MAX_INT, tr('profileValidation.aPosicaoDaTarefaE')),
      createdAt: asDate(item.createdAt, tr('profileValidation.aDataDeCriacaoDa')),
      updatedAt: asDate(item.updatedAt, tr('profileValidation.aDataDeAtualizacaoDa')),
      description: asText(
        item.description,
        MAX_TASK_DESCRIPTION_LENGTH,
        tr('profileValidation.aDescricaoDaTarefaE'),
        true
      ),
      startAt,
      dueAt,
      estimatedSeconds: asNullableInteger(
        item.estimatedSeconds,
        0,
        MAX_INT,
        tr('profileValidation.oTempoEstimadoDaTarefa')
      ),
      priority: asNullableChoice(
        item.priority,
        taskPriorities,
        tr('profileValidation.aPrioridadeDaTarefaE')
      ),
      completedAt: asNullableDate(item.completedAt, tr('profileValidation.aDataDeConclusaoDa')),
      completeWhenSubtasksComplete: asBoolean(
        item.completeWhenSubtasksComplete,
        tr('profileValidation.aOpcaoDeConclusaoPor')
      ),
      parentTaskId: asNullableUuid(item.parentTaskId, tr('profileValidation.aTarefaPaiEInvalida'))
    }
  })
  for (const task of tasks) {
    if (task.parentTaskId === null) continue
    if (task.parentTaskId === task.id) invalid(tr('profileValidation.umaTarefaNaoPodeSer'))
    const parent = tasks.find((candidate) => candidate.id === task.parentTaskId)
    if (!parent) invalid(tr('profileValidation.aTarefaReferenciaUmaTarefa', { id: task.id }))
    if (parent.parentTaskId !== null)
      invalid(tr('profileValidation.subtarefasNaoPodemConterSubtarefas'))
    if (parent.workspaceId !== task.workspaceId)
      invalid(tr('profileValidation.aSubtarefaDevePertencerAo'))
  }
  return tasks
}

export function validateTaskBoards(value: unknown, taskIds: Set<string>): ProfileTaskBoard[] {
  const ids = new Set<string>()
  return asList(value, tr('profileValidation.aListaTaskboardsEObrigatoria')).map((raw, index) => {
    const item = asRecord(raw, tr('profileValidation.muralInvalido', { v: index + 1 }))
    onlyKeys(item, ['taskId', 'content', 'updatedAt'], `taskBoards[${index}]`)
    const taskId = asUuid(item.taskId, tr('profileValidation.tarefaDoMuralInvalida'))
    if (!taskIds.has(taskId))
      invalid(tr('profileValidation.oMuralReferenciaUmaTarefa', { v: index + 1 }))
    if (ids.has(taskId)) invalid(tr('profileValidation.umaTarefaApareceComMais'))
    ids.add(taskId)
    return {
      taskId,
      content: validateBoardContent(item.content),
      updatedAt: asDate(item.updatedAt, tr('profileValidation.aDataDeAtualizacaoDo2'))
    }
  })
}

export function validateTaskTags(
  value: unknown,
  taskIds: Set<string>,
  tagIds: Set<string>
): ProfileTaskTag[] {
  const pairs = new Set<string>()
  return asList(value, tr('profileValidation.aListaTasktagsEObrigatoria')).map((raw, index) => {
    const item = asRecord(raw, tr('profileValidation.vinculoInvalido', { v: index + 1 }))
    onlyKeys(item, TASK_TAG_KEYS, `taskTags[${index}]`)
    const taskId = asUuid(item.taskId, tr('profileValidation.identificadorDeTarefaDoVinculo'))
    const tagId = asUuid(item.tagId, tr('profileValidation.identificadorDeTagDoVinculo'))
    if (!taskIds.has(taskId))
      invalid(tr('profileValidation.oVinculoReferenciaUmaTarefa', { v: index + 1 }))
    if (!tagIds.has(tagId))
      invalid(tr('profileValidation.oVinculoReferenciaUmaTag', { v: index + 1 }))
    const pair = `${taskId}/${tagId}`
    if (pairs.has(pair)) invalid(tr('profileValidation.umMesmoVinculoEntreTarefa'))
    pairs.add(pair)
    return { taskId, tagId }
  })
}

export function validateTimeEntries(value: unknown, taskIds: Set<string>): ProfileTimeEntry[] {
  const ids = new Set<string>()
  return asList(value, tr('profileValidation.aListaTimeentriesEObrigatoria')).map((raw, index) => {
    const item = asRecord(raw, tr('profileValidation.sessaoDeTempoInvalida', { v: index + 1 }))
    onlyKeys(item, TIME_ENTRY_KEYS, `timeEntries[${index}]`)
    const id = asUuid(item.id, tr('profileValidation.identificadorDeSessaoDeTempo'))
    if (ids.has(id)) invalid(tr('profileValidation.aSessaoDeTempoAparece', { id }))
    ids.add(id)
    const taskId = asUuid(item.taskId, tr('profileValidation.tarefaDaSessaoDeTempo'))
    if (!taskIds.has(taskId))
      invalid(tr('profileValidation.aSessaoDeTempoReferencia', { v: index + 1 }))
    return {
      id,
      taskId,
      startedAt: asDate(item.startedAt, tr('profileValidation.oInicioDaSessaoDe')),
      endedAt: asNullableDate(item.endedAt, tr('profileValidation.oFimDaSessaoDe'))
    }
  })
}

export function validateTimeAdjustments(
  value: unknown,
  taskIds: Set<string>
): ProfileTimeAdjustment[] {
  const ids = new Set<string>()
  return asList(value, tr('profileValidation.aListaTimeadjustmentsEObrigatoria')).map(
    (raw, index) => {
      const item = asRecord(raw, tr('profileValidation.ajusteDeTempoInvalido', { v: index + 1 }))
      onlyKeys(item, TIME_ADJUSTMENT_KEYS, `timeAdjustments[${index}]`)
      const id = asUuid(item.id, tr('profileValidation.identificadorDeAjusteDeTempo'))
      if (ids.has(id)) invalid(tr('profileValidation.oAjusteDeTempoAparece', { id }))
      ids.add(id)
      const taskId = asUuid(item.taskId, tr('profileValidation.tarefaDoAjusteDeTempo'))
      if (!taskIds.has(taskId))
        invalid(tr('profileValidation.oAjusteDeTempoReferencia', { v: index + 1 }))
      return {
        id,
        taskId,
        seconds: asInteger(
          item.seconds,
          -2147483648,
          MAX_INT,
          tr('profileValidation.osSegundosDoAjusteDe')
        ),
        createdAt: asDate(item.createdAt, tr('profileValidation.aDataDoAjusteDe'))
      }
    }
  )
}

function asNullableClock(value: unknown, message: string): string | null {
  return value === null ? null : asClock(value, message)
}

function validateTagIdList(value: unknown, tagIds: Set<string>, message: string): string[] {
  const ids = asList(value, message).map((tagId) =>
    asUuid(tagId, tr('profileValidation.identificadorDeTagInvalido'))
  )
  if (new Set(ids).size !== ids.length) invalid(tr('profileValidation.naoRepitaTags'))
  for (const id of ids)
    if (!tagIds.has(id)) invalid(tr('profileValidation.umaTagReferenciadaNaoExiste'))
  return ids
}

function validateSubtasks(value: unknown): TaskTemplateContent['subtasks'] {
  const items = asList(value, tr('profileValidation.asSubtarefasDevemSerUma'))
  if (items.length > MAX_TEMPLATE_SUBTASKS)
    invalid(tr('taskTemplateValidation.informeAteSubtarefas', { MAX_TEMPLATE_SUBTASKS }))
  return items.map((raw, index) => {
    const item = asRecord(raw, tr('profileValidation.subtarefaInvalida', { v: index + 1 }))
    onlyKeys(item, ['title'], `subtasks[${index}]`)
    return {
      title: asText(item.title, MAX_TASK_TITLE_LENGTH, tr('profileValidation.oTituloDaSubtarefaE'))
    }
  })
}

function contentFields(
  item: Record<string, unknown>,
  tagIds: Set<string>,
  where: string
): TaskTemplateContent {
  return {
    title: asText(
      item.title,
      MAX_TASK_TITLE_LENGTH,
      tr('profileValidation.oTituloEInvalido', { where })
    ),
    description: asText(
      item.description,
      MAX_TASK_DESCRIPTION_LENGTH,
      tr('profileValidation.aDescricaoEInvalida', { where }),
      true
    ),
    priority: asNullableChoice(
      item.priority,
      taskPriorities,
      tr('profileValidation.aPrioridadeEInvalida', { where })
    ),
    estimatedSeconds: asNullableInteger(
      item.estimatedSeconds,
      0,
      MAX_INT,
      tr('profileValidation.oTempoEstimadoEInvalido', { where })
    ),
    tagIds: validateTagIdList(
      item.tagIds,
      tagIds,
      tr('profileValidation.asTagsDevemSerUma', { where })
    ),
    subtasks: validateSubtasks(item.subtasks),
    startScheduleMode: asNullableChoice(
      item.startScheduleMode,
      ['fixed', 'after'] as const,
      tr('profileValidation.oModoDeInicioE', { where })
    ),
    startDayOffset: asNullableInteger(
      item.startDayOffset,
      0,
      MAX_SCHEDULE_DAY_OFFSET,
      tr('profileValidation.oDeslocamentoDeDiasDo', { where })
    ),
    startFixedTime: asNullableClock(
      item.startFixedTime,
      tr('profileValidation.oHorarioFixoDeInicio', { where })
    ),
    startElapsedMinutes: asNullableInteger(
      item.startElapsedMinutes,
      0,
      MAX_SCHEDULE_ELAPSED_MINUTES,
      tr('profileValidation.osMinutosDecorridosDoInicio', { where })
    ),
    dueScheduleMode: asNullableChoice(
      item.dueScheduleMode,
      ['fixed', 'after'] as const,
      tr('profileValidation.oModoDePrazoE', { where })
    ),
    dueDayOffset: asNullableInteger(
      item.dueDayOffset,
      0,
      MAX_SCHEDULE_DAY_OFFSET,
      tr('profileValidation.oDeslocamentoDeDiasDo2', { where })
    ),
    dueFixedTime: asNullableClock(
      item.dueFixedTime,
      tr('profileValidation.oHorarioFixoDePrazo', { where })
    ),
    dueElapsedMinutes: asNullableInteger(
      item.dueElapsedMinutes,
      0,
      MAX_SCHEDULE_ELAPSED_MINUTES,
      tr('profileValidation.osMinutosDecorridosDoPrazo', { where })
    ),
    // Ausente quando não há mural, para não mudar os pacotes de quem não usa.
    ...(item.board ? { board: validateBoardContent(item.board) } : {})
  }
}

function validateContent(value: unknown, tagIds: Set<string>, where: string): TaskTemplateContent {
  const content = asRecord(value, tr('profileValidation.oConteudoEInvalido', { where }))
  onlyKeys(content, CONTENT_KEYS, where)
  return contentFields(content, tagIds, where)
}

export function validateTaskTemplates(value: unknown, tagIds: Set<string>): ProfileTaskTemplate[] {
  const ids = new Set<string>()
  const names = new Set<string>()
  return asList(value, tr('profileValidation.aListaTasktemplatesEObrigatoria')).map(
    (raw, index) => {
      const item = asRecord(raw, tr('profileValidation.modeloInvalido', { v: index + 1 }))
      onlyKeys(item, TEMPLATE_KEYS, `taskTemplates[${index}]`)
      const id = asUuid(item.id, tr('profileValidation.identificadorDeModeloInvalido'))
      if (ids.has(id)) invalid(tr('profileValidation.oModeloApareceMaisDe', { id }))
      ids.add(id)
      const name = asText(
        item.name,
        MAX_TEMPLATE_NAME_LENGTH,
        tr('profileValidation.oNomeDoModeloDeve')
      )
      const normalized = name.toLocaleLowerCase('pt-BR')
      if (names.has(normalized)) invalid(tr('profileValidation.oModeloApareceMaisDe2', { name }))
      names.add(normalized)
      return {
        id,
        name,
        ...contentFields(item, tagIds, tr('profileValidation.doModelo', { v: index + 1 })),
        createdAt: asDate(item.createdAt, tr('profileValidation.aDataDeCriacaoDo2')),
        updatedAt: asDate(item.updatedAt, tr('profileValidation.aDataDeAtualizacaoDo3'))
      }
    }
  )
}

function validateRoutineItems(value: unknown, tagIds: Set<string>, where: string): RoutineItem[] {
  return asList(value, tr('profileValidation.osItensDevemSerUma', { where })).map((raw, index) => {
    const item = asRecord(raw, tr('profileValidation.itemInvalido', { v: index + 1, where }))
    onlyKeys(item, ROUTINE_ITEM_KEYS, `${where} (item ${index + 1})`)
    const taskStartTime = item.taskStartTime
    const taskDueTime = item.taskDueTime
    return {
      id: asUuid(item.id, tr('profileValidation.identificadorDeItemDeRotina')),
      content: validateContent(item.content, tagIds, `${where} (item ${index + 1})`),
      frequency: asChoice(
        item.frequency,
        routineFrequencies,
        tr('profileValidation.aFrequenciaDoItemE')
      ),
      interval: asInteger(item.interval, 1, MAX_INT, tr('profileValidation.oIntervaloDoItemE')),
      unit: asChoice(item.unit, routineFrequencyUnits, tr('profileValidation.aUnidadeDoItemE')),
      weekdays: asList(item.weekdays, tr('profileValidation.osDiasDaSemanaDo')).map((day) =>
        asInteger(day, 0, 6, tr('profileValidation.osDiasDaSemanaDo2'))
      ),
      dailyTime: asClock(item.dailyTime, tr('profileValidation.oHorarioDiarioDoItem')),
      ...(taskStartTime === undefined
        ? {}
        : { taskStartTime: asClock(taskStartTime, tr('profileValidation.oHorarioDeInicioDo')) }),
      ...(taskDueTime === undefined
        ? {}
        : { taskDueTime: asClock(taskDueTime, tr('profileValidation.oHorarioDePrazoDo')) }),
      status: asChoice(item.status, routineItemStatuses, tr('profileValidation.oEstadoDoItemE')),
      nextRunAt: asNullableDate(item.nextRunAt, tr('profileValidation.aProximaExecucaoDoItem')),
      addedAt: asDate(item.addedAt, tr('profileValidation.aDataDeInclusaoDo'))
    }
  })
}

export function validateRoutines(
  value: unknown,
  tagIds: Set<string>,
  workspaceIds?: Set<string>
): { routines: ProfileRoutine[]; itemIds: Set<string> } {
  const ids = new Set<string>()
  const itemIds = new Set<string>()
  const routines = asList(value, tr('profileValidation.aListaRoutinesEObrigatoria')).map(
    (raw, index) => {
      const item = asRecord(raw, tr('profileValidation.rotinaInvalida', { v: index + 1 }))
      onlyKeys(item, workspaceIds ? ROUTINE_KEYS_V2 : ROUTINE_KEYS, `routines[${index}]`)
      const id = asUuid(item.id, tr('profileValidation.identificadorDeRotinaInvalido'))
      if (ids.has(id)) invalid(tr('profileValidation.aRotinaApareceMaisDe', { id }))
      ids.add(id)
      const workspaceId = workspaceIds
        ? asWorkspaceId(item.workspaceId, tr('profileValidation.oWorkspaceDaRotinaE'))
        : GENERAL_WORKSPACE_ID
      if (workspaceIds && !workspaceIds.has(workspaceId))
        invalid(tr('profileValidation.aRotinaReferenciaUmWorkspace', { v: index + 1 }))
      const items = validateRoutineItems(
        item.items,
        tagIds,
        tr('profileValidation.daRotina', { v: index + 1 })
      )
      for (const routineItem of items) {
        if (itemIds.has(routineItem.id))
          invalid(tr('profileValidation.oItemApareceEmMais', { id: routineItem.id }))
        itemIds.add(routineItem.id)
      }
      const paused = asRecord(item.pausedItemStates, tr('profileValidation.osEstadosDePausaDa'))
      const pausedItemStates: Record<string, RoutineItemStatus> = {}
      for (const [itemId, status] of Object.entries(paused)) {
        const cleanId = asUuid(itemId, tr('profileValidation.identificadorDeItemPausadoInvalido'))
        if (!items.some((routineItem) => routineItem.id === cleanId))
          invalid(tr('profileValidation.aPausaReferenciaOItem', { cleanId }))
        pausedItemStates[cleanId] = asChoice(
          status,
          routineItemStatuses,
          tr('profileValidation.oEstadoDePausaDo')
        )
      }
      const startsAt = asDate(item.startsAt, tr('profileValidation.oInicioDaRotinaE'))
      const endsAt = asNullableDate(item.endsAt, tr('profileValidation.oTerminoDaRotinaE'))
      if (endsAt !== null && Date.parse(endsAt) < Date.parse(startsAt))
        invalid(tr('profileValidation.oTerminoDaRotinaDeve'))
      return {
        id,
        workspaceId,
        name: asText(item.name, MAX_ROUTINE_NAME_LENGTH, tr('profileValidation.oNomeDaRotinaDeve')),
        icon: asNullableText(item.icon, 100, tr('profileValidation.oIconeDaRotinaE')),
        description: asText(
          item.description,
          MAX_ROUTINE_DESCRIPTION_LENGTH,
          tr('profileValidation.aDescricaoDaRotinaE'),
          true
        ),
        startsAt,
        endsAt,
        runImmediately: asBoolean(
          item.runImmediately,
          tr('profileValidation.aOpcaoDeExecucaoImediata')
        ),
        status: asChoice(item.status, routineStatuses, tr('profileValidation.oEstadoDaRotinaE')),
        items,
        pausedItemStates,
        setupPending: asBoolean(
          item.setupPending,
          tr('profileValidation.aOpcaoDeConfiguracaoPendente')
        ),
        updatedAt: asDate(item.updatedAt, tr('profileValidation.aDataDeAtualizacaoDa2'))
      }
    }
  )
  return { routines, itemIds }
}

export function validateRoutineExecutions(
  value: unknown,
  taskIds: Set<string>,
  itemIds: Set<string>
): ProfileRoutineExecution[] {
  const keys = new Set<string>()
  return asList(value, tr('profileValidation.aListaRoutineexecutionsEObrigatoria')).map(
    (raw, index) => {
      const item = asRecord(raw, tr('profileValidation.execucaoDeRotinaInvalida', { v: index + 1 }))
      onlyKeys(item, ROUTINE_EXECUTION_KEYS, `routineExecutions[${index}]`)
      const itemId = asUuid(item.itemId, tr('profileValidation.identificadorDeItemDaExecucao'))
      if (!itemIds.has(itemId))
        invalid(tr('profileValidation.aExecucaoReferenciaUmItem', { v: index + 1 }))
      const occurrenceAt = asDate(item.occurrenceAt, tr('profileValidation.aOcorrenciaDaExecucaoE'))
      const key = `${itemId}/${occurrenceAt}`
      if (keys.has(key)) invalid(tr('profileValidation.aMesmaExecucaoDeRotina'))
      keys.add(key)
      const taskId = asNullableUuid(item.taskId, tr('profileValidation.aTarefaDaExecucaoE'))
      if (taskId !== null && !taskIds.has(taskId))
        invalid(tr('profileValidation.aExecucaoReferenciaUmaTarefa', { v: index + 1 }))
      return {
        itemId,
        occurrenceAt,
        taskId,
        error: asNullableText(
          item.error,
          MAX_TASK_DESCRIPTION_LENGTH,
          tr('profileValidation.oErroDaExecucaoE')
        ),
        completedAt: asNullableDate(item.completedAt, tr('profileValidation.aConclusaoDaExecucaoE'))
      }
    }
  )
}

export function validateSettings(value: unknown): Record<string, JsonValue> {
  const settings = asRecord(value, tr('profileValidation.oCampoSettingsDeveSer'))
  const result: Record<string, JsonValue> = {}
  for (const [key, raw] of Object.entries(settings)) {
    asText(key, 200, tr('profileValidation.aChaveDeUmaConfiguracao'))
    if (key === PREFERENCES_KEY) {
      const preferences = asRecord(raw, tr('profileValidation.asPreferenciasDoPerfilSao'))
      onlyKeys(preferences, PREFERENCE_KEYS, 'settings["app.preferences"]')
      try {
        validatePreferences(preferences)
      } catch (error) {
        invalid(
          error instanceof Error ? error.message : tr('appSettingService.preferenciasInvalidas')
        )
      }
      // Keep the received object as-is: the import merges the local file-dependent fields later.
      result[key] = preferences as JsonValue
    } else {
      result[key] = raw as JsonValue
    }
  }
  return result
}
