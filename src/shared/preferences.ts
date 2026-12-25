import {
  WORKSPACE_MUSIC_URL_PATTERN,
  WORKSPACE_BACKGROUND_URL_PATTERN,
  WORKSPACE_BACKGROUND_DATA_URL_PATTERN
} from './media'
import { DEFAULT_SYNC_API_URL, normalizeSyncApiUrl } from './sync'
import { taskPriorities, type TaskPriority } from './task'
import { tr } from './i18n'

export interface WorkspaceMusicEffects {
  lowpassEnabled: boolean
  lowpass: number
  reverbEnabled: boolean
  reverb: number
}

export const PREFERENCES_KEY = 'app.preferences'
export const UI_SOUND_VOLUME_PREVIEW_SOUND = 'hover' as const
export const MAX_WORKSPACE_BACKGROUND_BLUR = 20
export const MAX_WORKSPACE_BACKGROUND_IMAGE_SIZE_MB = 20
export const MAX_WORKSPACE_BACKGROUND_DIMENSION = 2560
const MAX_WORKSPACE_BACKGROUND_IMAGE_DATA_LENGTH =
  Math.ceil((MAX_WORKSPACE_BACKGROUND_IMAGE_SIZE_MB * 1024 * 1024 * 4) / 3) + 64
export const PRIORITIES = taskPriorities
export type InitialView = 'list' | 'table' | 'kanban' | 'gantt'
export type TaskSortField =
  'title' | 'priority' | 'startAt' | 'dueAt' | 'estimatedSeconds' | 'tracked' | 'createdAt'
export type SortDirection = 'asc' | 'desc'
/** Configuração com os filtros de tarefas de cada workspace; é local, não sincroniza. */
export const TASK_FILTERS_KEY = 'guil.taskFilters'
export type TaskGroupBy = 'none' | 'status' | 'tag' | 'priority' | 'workspace'
export interface TaskOrganization {
  field: TaskSortField
  direction: SortDirection
  groupBy: TaskGroupBy
}

export const DEFAULT_TASK_ORGANIZATION: TaskOrganization = {
  field: 'createdAt',
  direction: 'asc',
  groupBy: 'none'
}

export interface TaskReminderOption {
  minutes: number
  enabled: boolean
}
export interface TaskReminderPreferences {
  start: TaskReminderOption[]
  due: TaskReminderOption[]
}

export interface WorkspaceBackgroundImage {
  source: string
  name: string
  sizeBytes: number
}

const DEFAULT_REMINDER_MINUTES = [5, 30, 60, 300]

export const DEFAULT_TASK_REMINDERS: TaskReminderPreferences = {
  start: DEFAULT_REMINDER_MINUTES.map((minutes) => ({ minutes, enabled: minutes !== 300 })),
  due: DEFAULT_REMINDER_MINUTES.map((minutes) => ({ minutes, enabled: true }))
}

export type AutoBackupMode = 'interval' | 'change'
export type AutoBackupUnit = 'seconds' | 'minutes' | 'hours' | 'days'
export interface AutoBackupPreferences {
  enabled: boolean
  mode: AutoBackupMode
  intervalValue: number
  intervalUnit: AutoBackupUnit
  /** Espera após a última alteração; nunca há backup instantâneo. */
  delayValue: number
  delayUnit: AutoBackupUnit
  /** Automáticos e pré-pull juntos; ao passar, os mais antigos são apagados. */
  maxBackups: number
  /** null = pasta padrão dentro dos dados do aplicativo. */
  directory: string | null
}

export const MAX_AUTO_BACKUP_VALUE = 999
export const DEFAULT_AUTO_BACKUP: AutoBackupPreferences = {
  enabled: false,
  mode: 'interval',
  intervalValue: 1,
  intervalUnit: 'hours',
  delayValue: 1,
  delayUnit: 'minutes',
  maxBackups: 30,
  directory: null
}

const AUTO_BACKUP_UNIT_MS: Record<AutoBackupUnit, number> = {
  seconds: 1000,
  minutes: 60_000,
  hours: 3_600_000,
  days: 86_400_000
}

export function autoBackupDurationMs(value: number, unit: AutoBackupUnit): number {
  return value * AUTO_BACKUP_UNIT_MS[unit]
}

export interface Preferences {
  workspaceMusicEffects: WorkspaceMusicEffects
  theme: 'dark' | 'light'
  primaryColor: string | null
  customPrimaryColors: string[]
  density: 'comfortable' | 'compact'
  reduceMotion: boolean
  /** Cursores do próprio app no lugar dos do sistema. */
  customCursor: boolean
  uiSoundsEnabled: boolean
  uiSoundsVolume: number
  workspaceMusicEnabled: boolean
  workspaceMusicVolume: number
  workspaceMusicCustomUrl: string | null
  workspaceMusicCustomName: string | null
  workspaceBackgroundImages: WorkspaceBackgroundImage[]
  workspaceBackgroundImageIndex: number | null
  workspaceBackgroundOpacity: number
  workspaceBackgroundBlur: number
  workspaceBackgroundScope: 'workspace' | 'window'
  humanDateLabels: boolean
  humanDateRange: number
  initialView: InitialView
  taskOrganization: TaskOrganization
  taskReminders: TaskReminderPreferences
  priorities: Record<TaskPriority, { label: string; color: string }>
  syncApiUrl: string
  syncEnabled: boolean
  syncAutoCommit: boolean
  autoBackup: AutoBackupPreferences
}

export const DEFAULT_PREFERENCES: Preferences = {
  workspaceMusicEffects: { lowpassEnabled: true, lowpass: 50, reverbEnabled: false, reverb: 0 },
  theme: 'dark',
  primaryColor: null,
  customPrimaryColors: [],
  density: 'comfortable',
  reduceMotion: false,
  customCursor: false,
  uiSoundsEnabled: true,
  uiSoundsVolume: 50,
  workspaceMusicEnabled: true,
  workspaceMusicVolume: 5,
  workspaceMusicCustomUrl: null,
  workspaceMusicCustomName: null,
  workspaceBackgroundImages: [],
  workspaceBackgroundImageIndex: null,
  workspaceBackgroundOpacity: 12,
  workspaceBackgroundBlur: 9,
  workspaceBackgroundScope: 'workspace',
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
  },
  syncApiUrl: DEFAULT_SYNC_API_URL,
  syncEnabled: false,
  syncAutoCommit: false,
  autoBackup: DEFAULT_AUTO_BACKUP
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function validateReminderSchedule(value: unknown, name: string): TaskReminderOption[] {
  if (!Array.isArray(value)) throw new Error(tr('preferences.lembretesDeInvalidos', { name }))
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
      throw new Error(tr('preferences.opcaoDeLembreteDeInvalida', { name }))
    if (minutesSeen.has(option.minutes))
      throw new Error(tr('preferences.osIntervalosDeLembreteDe', { name }))
    minutesSeen.add(option.minutes)
    options.push({ minutes: option.minutes, enabled: option.enabled })
  }
  for (const minutes of DEFAULT_REMINDER_MINUTES) {
    if (!minutesSeen.has(minutes))
      throw new Error(tr('preferences.osIntervalosPadraoDeLembrete', { name }))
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
  if (!isRecord(value)) throw new Error(tr('preferences.preferenciasDeLembretesInvalidas'))
  return {
    start: validateReminderSchedule(value.start, tr('profileDiffView.inicio')),
    due: validateReminderSchedule(value.due, tr('profileDiffView.prazo'))
  }
}

function validateTaskOrganization(value: unknown): TaskOrganization {
  if (value === undefined) return { ...DEFAULT_TASK_ORGANIZATION }
  if (!isRecord(value)) throw new Error(tr('preferences.preferenciaDeAgrupamentoEOrdenacao'))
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
    throw new Error(tr('preferences.campoDeOrdenacaoInvalido'))
  if (value.direction !== 'asc' && value.direction !== 'desc')
    throw new Error(tr('preferences.ordemDeClassificacaoInvalida'))
  const legacyGroupByStatus = value.groupByStatus
  const groupBy =
    value.groupBy === undefined && typeof legacyGroupByStatus === 'boolean'
      ? legacyGroupByStatus
        ? 'status'
        : 'none'
      : value.groupBy
  if (
    groupBy !== 'none' &&
    groupBy !== 'status' &&
    groupBy !== 'tag' &&
    groupBy !== 'priority' &&
    groupBy !== 'workspace'
  )
    throw new Error(tr('preferences.preferenciaDeAgrupamentoInvalida'))
  return {
    field: value.field as TaskSortField,
    direction: value.direction,
    groupBy
  }
}

function validateAutoBackup(value: unknown): AutoBackupPreferences {
  if (value === undefined) return { ...DEFAULT_AUTO_BACKUP }
  const isDuration = (amount: unknown, unit: unknown): boolean =>
    typeof amount === 'number' &&
    Number.isInteger(amount) &&
    amount >= 1 &&
    amount <= MAX_AUTO_BACKUP_VALUE &&
    typeof unit === 'string' &&
    Object.hasOwn(AUTO_BACKUP_UNIT_MS, unit)
  const maxBackups = isRecord(value)
    ? (value.maxBackups ?? DEFAULT_AUTO_BACKUP.maxBackups)
    : undefined
  if (
    !isRecord(value) ||
    typeof maxBackups !== 'number' ||
    !Number.isInteger(maxBackups) ||
    maxBackups < 1 ||
    maxBackups > MAX_AUTO_BACKUP_VALUE ||
    typeof value.enabled !== 'boolean' ||
    (value.mode !== 'interval' && value.mode !== 'change') ||
    !isDuration(value.intervalValue, value.intervalUnit) ||
    !isDuration(value.delayValue, value.delayUnit) ||
    (value.directory !== null &&
      (typeof value.directory !== 'string' ||
        !value.directory.trim() ||
        value.directory.length > 4096))
  )
    throw new Error(tr('preferences.asPreferenciasDeBackupAutomatico'))
  return {
    enabled: value.enabled,
    mode: value.mode,
    intervalValue: value.intervalValue as number,
    intervalUnit: value.intervalUnit as AutoBackupUnit,
    delayValue: value.delayValue as number,
    delayUnit: value.delayUnit as AutoBackupUnit,
    maxBackups,
    directory: value.directory as string | null
  }
}

/** Strict validation at the persistence boundary; stable priority IDs never change. */
export function validatePreferences(value: unknown): Preferences {
  if (!isRecord(value)) throw new Error(tr('appSettingService.preferenciasInvalidas'))
  const rawEffects = value.workspaceMusicEffects ?? DEFAULT_PREFERENCES.workspaceMusicEffects
  if (
    !isRecord(rawEffects) ||
    typeof rawEffects.lowpassEnabled !== 'boolean' ||
    typeof rawEffects.reverbEnabled !== 'boolean' ||
    typeof rawEffects.lowpass !== 'number' ||
    !Number.isInteger(rawEffects.lowpass) ||
    rawEffects.lowpass < 0 ||
    rawEffects.lowpass > 100 ||
    typeof rawEffects.reverb !== 'number' ||
    !Number.isInteger(rawEffects.reverb) ||
    rawEffects.reverb < 0 ||
    rawEffects.reverb > 100
  )
    throw new Error(tr('preferences.osEfeitosDaMusicaSao'))
  const workspaceMusicEffects: WorkspaceMusicEffects = {
    lowpassEnabled: rawEffects.lowpassEnabled,
    lowpass: rawEffects.lowpass,
    reverbEnabled: rawEffects.reverbEnabled,
    reverb: rawEffects.reverb
  }
  const rawColors = value.customPrimaryColors ?? []
  if (
    !Array.isArray(rawColors) ||
    rawColors.some((color) => typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color))
  )
    throw new Error(tr('preferences.aListaDeCoresPrimarias'))
  const customPrimaryColors = [
    ...new Set<string>(rawColors.map((color: string) => color.toLowerCase()))
  ]
  const rawPrimaryColor = value.primaryColor ?? null
  if (
    rawPrimaryColor !== null &&
    (typeof rawPrimaryColor !== 'string' ||
      !customPrimaryColors.includes(rawPrimaryColor.toLowerCase()))
  )
    throw new Error(tr('preferences.aCorPrimariaSelecionadaE'))
  const primaryColor = typeof rawPrimaryColor === 'string' ? rawPrimaryColor.toLowerCase() : null
  if (value.theme !== 'dark' && value.theme !== 'light')
    throw new Error(tr('preferences.temaInvalido'))
  if (value.density !== 'comfortable' && value.density !== 'compact')
    throw new Error(tr('preferences.densidadeInvalida'))
  if (typeof value.reduceMotion !== 'boolean')
    throw new Error(tr('preferences.preferenciaDeAnimacaoInvalida'))
  const customCursor = value.customCursor ?? false
  if (typeof customCursor !== 'boolean')
    throw new Error(tr('preferences.preferenciaDeCursorInvalida'))
  const uiSoundsEnabled =
    value.uiSoundsEnabled === undefined
      ? DEFAULT_PREFERENCES.uiSoundsEnabled
      : value.uiSoundsEnabled
  if (typeof uiSoundsEnabled !== 'boolean')
    throw new Error(tr('preferences.preferenciaDeSonsInvalida'))
  const uiSoundsVolume = value.uiSoundsVolume === undefined ? 100 : value.uiSoundsVolume
  if (
    typeof uiSoundsVolume !== 'number' ||
    !Number.isInteger(uiSoundsVolume) ||
    uiSoundsVolume < 0 ||
    uiSoundsVolume > 100
  )
    throw new Error(tr('preferences.oVolumeDosSonsDa'))
  const workspaceMusicEnabled =
    value.workspaceMusicEnabled === undefined ? true : value.workspaceMusicEnabled
  if (typeof workspaceMusicEnabled !== 'boolean')
    throw new Error(tr('preferences.aPreferenciaDaMusicaDe'))
  const workspaceMusicVolume =
    value.workspaceMusicVolume === undefined ? 18 : value.workspaceMusicVolume
  if (
    typeof workspaceMusicVolume !== 'number' ||
    !Number.isInteger(workspaceMusicVolume) ||
    workspaceMusicVolume < 0 ||
    workspaceMusicVolume > 100
  )
    throw new Error(tr('preferences.oVolumeDaMusicaDeve'))
  const workspaceMusicCustomUrl =
    value.workspaceMusicCustomUrl === undefined ? null : value.workspaceMusicCustomUrl
  if (
    workspaceMusicCustomUrl !== null &&
    (typeof workspaceMusicCustomUrl !== 'string' ||
      (!workspaceMusicCustomUrl.startsWith('file:') &&
        !WORKSPACE_MUSIC_URL_PATTERN.test(workspaceMusicCustomUrl)))
  )
    throw new Error(tr('preferences.oArquivoDaMusicaPersonalizada'))
  const workspaceMusicCustomName =
    value.workspaceMusicCustomName === undefined ? null : value.workspaceMusicCustomName
  if (
    workspaceMusicCustomName !== null &&
    (typeof workspaceMusicCustomName !== 'string' ||
      !workspaceMusicCustomName.trim() ||
      workspaceMusicCustomName.length > 255)
  )
    throw new Error(tr('preferences.oNomeDaMusicaPersonalizada'))
  if ((workspaceMusicCustomUrl === null) !== (workspaceMusicCustomName === null))
    throw new Error(tr('preferences.osDadosDaMusicaPersonalizada'))
  const isValidWorkspaceBackgroundSource = (source: unknown): source is string =>
    typeof source === 'string' &&
    ((source.length <= MAX_WORKSPACE_BACKGROUND_IMAGE_DATA_LENGTH &&
      WORKSPACE_BACKGROUND_DATA_URL_PATTERN.test(source)) ||
      WORKSPACE_BACKGROUND_URL_PATTERN.test(source))
  const legacyBackgroundSource = value.workspaceBackgroundImage ?? null
  const legacyBackgroundName =
    value.workspaceBackgroundImageName ?? tr('workspaceBackgroundSettings.imagemPersonalizada')
  const rawBackgroundImages =
    value.workspaceBackgroundImages === undefined
      ? legacyBackgroundSource === null
        ? []
        : [{ source: legacyBackgroundSource, name: legacyBackgroundName }]
      : value.workspaceBackgroundImages
  if (!Array.isArray(rawBackgroundImages)) throw new Error(tr('preferences.aListaDeImagensDe'))
  const workspaceBackgroundImages = rawBackgroundImages.map((image) => {
    if (
      !isRecord(image) ||
      !isValidWorkspaceBackgroundSource(image.source) ||
      typeof image.name !== 'string' ||
      !image.name.trim() ||
      image.name.length > 255 ||
      (image.sizeBytes !== undefined &&
        (typeof image.sizeBytes !== 'number' ||
          !Number.isSafeInteger(image.sizeBytes) ||
          image.sizeBytes < 0 ||
          image.sizeBytes > MAX_WORKSPACE_BACKGROUND_IMAGE_SIZE_MB * 1024 * 1024))
    )
      throw new Error(tr('preferences.umaImagemDaListaDe'))
    const sizeBytes =
      image.sizeBytes ??
      (image.source.startsWith('data:image/')
        ? (() => {
            const base64 = image.source.slice(image.source.indexOf(',') + 1)
            const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0
            return Math.max(0, Math.floor((base64.length * 3) / 4) - padding)
          })()
        : 0)
    return { source: image.source, name: image.name.trim(), sizeBytes }
  })
  const workspaceBackgroundImageIndex =
    value.workspaceBackgroundImageIndex === undefined
      ? legacyBackgroundSource === null
        ? null
        : 0
      : value.workspaceBackgroundImageIndex
  if (
    workspaceBackgroundImageIndex !== null &&
    (typeof workspaceBackgroundImageIndex !== 'number' ||
      !Number.isInteger(workspaceBackgroundImageIndex) ||
      workspaceBackgroundImageIndex < 0 ||
      workspaceBackgroundImageIndex >= workspaceBackgroundImages.length)
  )
    throw new Error(tr('preferences.aImagemDeFundoSelecionada'))
  const workspaceBackgroundOpacity =
    value.workspaceBackgroundOpacity === undefined
      ? DEFAULT_PREFERENCES.workspaceBackgroundOpacity
      : value.workspaceBackgroundOpacity
  if (
    typeof workspaceBackgroundOpacity !== 'number' ||
    !Number.isInteger(workspaceBackgroundOpacity) ||
    workspaceBackgroundOpacity < 0 ||
    workspaceBackgroundOpacity > 100
  )
    throw new Error(tr('preferences.aOpacidadeDaImagemDe'))
  const workspaceBackgroundScope =
    value.workspaceBackgroundScope ?? DEFAULT_PREFERENCES.workspaceBackgroundScope
  if (workspaceBackgroundScope !== 'workspace' && workspaceBackgroundScope !== 'window')
    throw new Error(tr('preferences.aAreaDaImagemDe'))
  const workspaceBackgroundBlur =
    value.workspaceBackgroundBlur === undefined
      ? DEFAULT_PREFERENCES.workspaceBackgroundBlur
      : value.workspaceBackgroundBlur
  if (
    typeof workspaceBackgroundBlur !== 'number' ||
    !Number.isInteger(workspaceBackgroundBlur) ||
    workspaceBackgroundBlur < 0 ||
    workspaceBackgroundBlur > MAX_WORKSPACE_BACKGROUND_BLUR
  )
    throw new Error(tr('preferences.oDesfoqueDaImagemDe', { MAX_WORKSPACE_BACKGROUND_BLUR }))
  const humanDateLabels =
    value.humanDateLabels === undefined
      ? DEFAULT_PREFERENCES.humanDateLabels
      : value.humanDateLabels
  if (typeof humanDateLabels !== 'boolean')
    throw new Error(tr('preferences.preferenciaDeDatasRelativasInvalida'))
  const humanDateRange =
    value.humanDateRange === undefined ? DEFAULT_PREFERENCES.humanDateRange : value.humanDateRange
  if (
    typeof humanDateRange !== 'number' ||
    !Number.isInteger(humanDateRange) ||
    humanDateRange < 1 ||
    humanDateRange > 30
  )
    throw new Error(tr('preferences.intervaloDeDatasRelativasInvalido'))
  if (!['home', 'list', 'table', 'kanban', 'gantt'].includes(value.initialView as string))
    throw new Error(tr('preferences.visualizacaoInicialInvalida'))
  const taskOrganization = validateTaskOrganization(value.taskOrganization)
  const taskReminders = validateTaskReminders(value.taskReminders)
  if (!isRecord(value.priorities)) throw new Error(tr('preferences.prioridadesInvalidas'))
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
      throw new Error(tr('preferences.oNomeDeCadaPrioridade'))
    const label = item.label.trim()
    const normalized = label.toLocaleLowerCase('pt-BR')
    if (labels.has(normalized)) throw new Error(tr('preferences.useNomesDiferentesParaCada'))
    labels.add(normalized)
    if (typeof item.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(item.color))
      throw new Error(tr('preferences.aCorDeveUsarO'))
    priorities[id] = { label, color: item.color.toLowerCase() }
  }
  const syncApiUrl = normalizeSyncApiUrl(value.syncApiUrl ?? DEFAULT_SYNC_API_URL)
  const syncEnabled = value.syncEnabled === undefined ? false : value.syncEnabled
  if (typeof syncEnabled !== 'boolean')
    throw new Error(tr('preferences.aPreferenciaDeSincronizacaoE'))
  const syncAutoCommit = value.syncAutoCommit === undefined ? false : value.syncAutoCommit
  if (typeof syncAutoCommit !== 'boolean')
    throw new Error(tr('preferences.aPreferenciaDeSincronizacaoAutomatica'))
  return {
    theme: value.theme,
    workspaceMusicEffects,
    primaryColor,
    customPrimaryColors,
    density: value.density,
    reduceMotion: value.reduceMotion,
    customCursor,
    uiSoundsEnabled,
    uiSoundsVolume,
    workspaceMusicEnabled,
    workspaceMusicVolume,
    workspaceMusicCustomUrl,
    workspaceMusicCustomName,
    workspaceBackgroundImages,
    workspaceBackgroundImageIndex,
    workspaceBackgroundOpacity,
    workspaceBackgroundBlur,
    workspaceBackgroundScope,
    humanDateLabels,
    humanDateRange,
    initialView: (value.initialView === 'home' ? 'list' : value.initialView) as InitialView,
    taskOrganization,
    taskReminders,
    priorities,
    syncApiUrl,
    syncEnabled,
    syncAutoCommit,
    autoBackup: validateAutoBackup(value.autoBackup)
  }
}
