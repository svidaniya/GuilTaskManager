import { UiSound } from '@renderer/components/uiSounds'
import type { TaskPriority } from './task'

export const PREFERENCES_KEY = 'app.preferences'
export const UI_SOUND_VOLUME_PREVIEW_SOUND : UiSound = 'hover' as const
export const PRIORITIES: TaskPriority[] = ['Urgente', 'Alta', 'Normal', 'Baixa']
export type InitialView = 'list' | 'table' | 'kanban' | 'gantt'
export type TaskSortField =
  'title' | 'priority' | 'startAt' | 'dueAt' | 'estimatedSeconds' | 'tracked' | 'createdAt'
export type SortDirection = 'asc' | 'desc'
export interface TaskOrganization {
  field: TaskSortField
  direction: SortDirection
  groupByStatus: boolean
}

export const DEFAULT_TASK_ORGANIZATION: TaskOrganization = {
  field: 'createdAt',
  direction: 'asc',
  groupByStatus: false
}

export interface TaskReminderOption {
  minutes: number
  enabled: boolean
}
export interface TaskReminderPreferences {
  start: TaskReminderOption[]
  due: TaskReminderOption[]
}

const DEFAULT_REMINDER_MINUTES = [5, 30, 60, 300]

export const DEFAULT_TASK_REMINDERS: TaskReminderPreferences = {
  start: DEFAULT_REMINDER_MINUTES.map((minutes) => ({ minutes, enabled: minutes !== 300 })),
  due: DEFAULT_REMINDER_MINUTES.map((minutes) => ({ minutes, enabled: true }))
}

export interface Preferences {
  theme: 'dark' | 'light'
  density: 'comfortable' | 'compact'
  reduceMotion: boolean
  uiSoundsEnabled: boolean
  uiSoundsVolume: number
  workspaceMusicEnabled: boolean
  workspaceMusicVolume: number
  workspaceMusicCustomUrl: string | null
  workspaceMusicCustomName: string | null
  humanDateLabels: boolean
  humanDateRange: number
  initialView: InitialView
  taskOrganization: TaskOrganization
  taskReminders: TaskReminderPreferences
  priorities: Record<TaskPriority, { label: string; color: string }>
}

export const DEFAULT_PREFERENCES: Preferences = {
  theme: 'dark',
  density: 'comfortable',
  reduceMotion: false,
  uiSoundsEnabled: true,
  uiSoundsVolume: 50,
  workspaceMusicEnabled: true,
  workspaceMusicVolume: 5,
  workspaceMusicCustomUrl: null,
  workspaceMusicCustomName: null,
  humanDateLabels: true,
  humanDateRange: 2,
  initialView: 'list',
  taskOrganization: DEFAULT_TASK_ORGANIZATION,
  taskReminders: DEFAULT_TASK_REMINDERS,
  priorities: {
    Urgente: { label: 'Urgente', color: '#ed8b8b' },
    Alta: { label: 'Alta', color: '#e1b86b' },
    Normal: { label: 'Normal', color: '#82a9ff' },
    Baixa: { label: 'Baixa', color: '#9698a2' }
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function validateReminderSchedule(value: unknown, name: string): TaskReminderOption[] {
  if (!Array.isArray(value)) throw new Error(`Lembretes de ${name} inválidos.`)
  const options: TaskReminderOption[] = []
  const minutesSeen = new Set<number>()
  for (const option of value) {
    if (
      !isRecord(option) ||
      typeof option.minutes !== 'number' ||
      !Number.isSafeInteger(option.minutes) ||
      option.minutes < 1 ||
      typeof option.enabled !== 'boolean'
    )
      throw new Error(`Opção de lembrete de ${name} inválida.`)
    if (minutesSeen.has(option.minutes))
      throw new Error(`Os intervalos de lembrete de ${name} não podem se repetir.`)
    minutesSeen.add(option.minutes)
    options.push({ minutes: option.minutes, enabled: option.enabled })
  }
  for (const minutes of DEFAULT_REMINDER_MINUTES) {
    if (!minutesSeen.has(minutes))
      throw new Error(`Os intervalos padrão de lembrete de ${name} devem ser mantidos.`)
  }
  return options.sort((a, b) => a.minutes - b.minutes)
}

function defaultTaskReminders(): TaskReminderPreferences {
  return {
    start: DEFAULT_TASK_REMINDERS.start.map((option) => ({ ...option })),
    due: DEFAULT_TASK_REMINDERS.due.map((option) => ({ ...option }))
  }
}

function validateTaskReminders(value: unknown): TaskReminderPreferences {
  if (value === undefined) return defaultTaskReminders()
  if (!isRecord(value)) throw new Error('Preferências de lembretes inválidas.')
  return {
    start: validateReminderSchedule(value.start, 'início'),
    due: validateReminderSchedule(value.due, 'prazo')
  }
}

function validateTaskOrganization(value: unknown): TaskOrganization {
  if (value === undefined) return { ...DEFAULT_TASK_ORGANIZATION }
  if (!isRecord(value)) throw new Error('Preferência de agrupamento e ordenação inválida.')
  const fields: TaskSortField[] = [
    'title',
    'priority',
    'startAt',
    'dueAt',
    'estimatedSeconds',
    'tracked',
    'createdAt'
  ]
  if (!fields.includes(value.field as TaskSortField))
    throw new Error('Campo de ordenação inválido.')
  if (value.direction !== 'asc' && value.direction !== 'desc')
    throw new Error('Ordem de classificação inválida.')
  if (typeof value.groupByStatus !== 'boolean')
    throw new Error('Preferência de agrupamento inválida.')
  return {
    field: value.field as TaskSortField,
    direction: value.direction,
    groupByStatus: value.groupByStatus
  }
}

/** Strict validation at the persistence boundary; stable priority IDs never change. */
export function validatePreferences(value: unknown): Preferences {
  if (!isRecord(value)) throw new Error('Preferências inválidas.')
  if (value.theme !== 'dark' && value.theme !== 'light') throw new Error('Tema inválido.')
  if (value.density !== 'comfortable' && value.density !== 'compact')
    throw new Error('Densidade inválida.')
  if (typeof value.reduceMotion !== 'boolean') throw new Error('Preferência de animação inválida.')
  const uiSoundsEnabled =
    value.uiSoundsEnabled === undefined
      ? DEFAULT_PREFERENCES.uiSoundsEnabled
      : value.uiSoundsEnabled
  if (typeof uiSoundsEnabled !== 'boolean') throw new Error('Preferência de sons inválida.')
  const uiSoundsVolume = value.uiSoundsVolume === undefined ? 100 : value.uiSoundsVolume
  if (
    typeof uiSoundsVolume !== 'number' ||
    !Number.isInteger(uiSoundsVolume) ||
    uiSoundsVolume < 0 ||
    uiSoundsVolume > 100
  )
    throw new Error('O volume dos sons da interface deve estar entre 0 e 100.')
  const workspaceMusicEnabled =
    value.workspaceMusicEnabled === undefined ? true : value.workspaceMusicEnabled
  if (typeof workspaceMusicEnabled !== 'boolean')
    throw new Error('A preferência da música de fundo é inválida.')
  const workspaceMusicVolume =
    value.workspaceMusicVolume === undefined ? 18 : value.workspaceMusicVolume
  if (
    typeof workspaceMusicVolume !== 'number' ||
    !Number.isInteger(workspaceMusicVolume) ||
    workspaceMusicVolume < 0 ||
    workspaceMusicVolume > 100
  )
    throw new Error('O volume da música deve estar entre 0 e 100.')
  const workspaceMusicCustomUrl =
    value.workspaceMusicCustomUrl === undefined ? null : value.workspaceMusicCustomUrl
  if (
    workspaceMusicCustomUrl !== null &&
    (typeof workspaceMusicCustomUrl !== 'string' ||
      (!workspaceMusicCustomUrl.startsWith('file:') &&
        !/^guil-music:\/\/workspace\/[0-9a-f-]{36}\.(mp3|wav|ogg|m4a|aac|flac)$/i.test(
          workspaceMusicCustomUrl
        )))
  )
    throw new Error('O arquivo da música personalizada é inválido.')
  const workspaceMusicCustomName =
    value.workspaceMusicCustomName === undefined ? null : value.workspaceMusicCustomName
  if (
    workspaceMusicCustomName !== null &&
    (typeof workspaceMusicCustomName !== 'string' ||
      !workspaceMusicCustomName.trim() ||
      workspaceMusicCustomName.length > 255)
  )
    throw new Error('O nome da música personalizada é inválido.')
  if ((workspaceMusicCustomUrl === null) !== (workspaceMusicCustomName === null))
    throw new Error('Os dados da música personalizada estão incompletos.')
  const humanDateLabels =
    value.humanDateLabels === undefined
      ? DEFAULT_PREFERENCES.humanDateLabels
      : value.humanDateLabels
  if (typeof humanDateLabels !== 'boolean')
    throw new Error('Preferência de datas relativas inválida.')
  const humanDateRange =
    value.humanDateRange === undefined ? DEFAULT_PREFERENCES.humanDateRange : value.humanDateRange
  if (
    typeof humanDateRange !== 'number' ||
    !Number.isInteger(humanDateRange) ||
    humanDateRange < 1 ||
    humanDateRange > 30
  )
    throw new Error('Intervalo de datas relativas inválido.')
  if (!['home', 'list', 'table', 'kanban', 'gantt'].includes(value.initialView as string))
    throw new Error('Visualização inicial inválida.')
  const taskOrganization = validateTaskOrganization(value.taskOrganization)
  const taskReminders = validateTaskReminders(value.taskReminders)
  if (!isRecord(value.priorities)) throw new Error('Prioridades inválidas.')
  const priorities = {} as Preferences['priorities']
  const labels = new Set<string>()
  for (const id of PRIORITIES) {
    const item = value.priorities[id]
    if (
      !isRecord(item) ||
      typeof item.label !== 'string' ||
      !item.label.trim() ||
      item.label.trim().length > 40
    )
      throw new Error('O nome de cada prioridade deve ter entre 1 e 40 caracteres.')
    const label = item.label.trim()
    const normalized = label.toLocaleLowerCase('pt-BR')
    if (labels.has(normalized)) throw new Error('Use nomes diferentes para cada prioridade.')
    labels.add(normalized)
    if (typeof item.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(item.color))
      throw new Error('A cor deve usar o formato HEX com seis dígitos.')
    priorities[id] = { label, color: item.color.toLowerCase() }
  }
  return {
    theme: value.theme,
    density: value.density,
    reduceMotion: value.reduceMotion,
    uiSoundsEnabled,
    uiSoundsVolume,
    workspaceMusicEnabled,
    workspaceMusicVolume,
    workspaceMusicCustomUrl,
    workspaceMusicCustomName,
    humanDateLabels,
    humanDateRange,
    initialView: (value.initialView === 'home' ? 'list' : value.initialView) as InitialView,
    taskOrganization,
    taskReminders,
    priorities
  }
}
