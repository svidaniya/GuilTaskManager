import { mkdir, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { profileExportPath, type ApiConfig } from '../config/api'
import * as settingsModel from '../models/appSetting.model'
import type { AppSetting } from '../models/appSetting.model'
import * as profilesModel from '../models/profile.model'
import { atomic, database } from '../models/database'
import { jsonInput } from '../models/json'
import { MAX_PROFILE_NAME_LENGTH } from '../shared/config'
import { ApiError, requireRecord } from '../shared/apiError'
import {
  PREFERENCES_KEY,
  TASK_FILTERS_KEY,
  validatePreferences,
  DEFAULT_PREFERENCES
} from '../shared/preferences'
import { SYNC_STATE_KEY } from '../shared/sync'
import {
  PROFILE_JSON_FORMAT_VERSION,
  type ProfileEntityCounts,
  type ProfileImportResult,
  type ProfileJson,
  type ProfileWorkspace
} from '../shared/profileSync'
import { PROFILE_ENTITY_KEYS, type ProfileEntityKey } from '../shared/profileEntities'
import type { JsonValue } from '../shared/api'
import { ACTIVE_WORKSPACE_SETTING_KEY, GENERAL_WORKSPACE_ID } from '../shared/workspace'
import { migrateProfileRoot } from './profileMigrations'
import { profileEntities } from './profileEntities'
import { asDate, asRecord, asText, onlyKeys, validateSettings } from './profileValidation'
import { tr } from '../shared/i18n'

let config: ApiConfig

export function configure(value: ApiConfig): void {
  config = value
}

export async function buildProfileJson(): Promise<ProfileJson> {
  const [settings, profile, ...entityRows] = await Promise.all([
    settingsModel.findAll(),
    Promise.resolve(requireRecord(profilesModel.selected())),
    ...profileEntities.map((entity) => entity.exportRows())
  ])
  const document: Record<string, unknown> = {
    formatVersion: PROFILE_JSON_FORMAT_VERSION,
    exportedAt: new Date().toISOString(),
    appVersion: config.appVersion,
    profile: { name: profile.name },
    settings: settingsForExport(settings)
  }
  profileEntities.forEach((entity, index) => {
    document[entity.key] = entityRows[index]
  })
  // Serialize once so the returned object is exactly the document written to the file.
  return JSON.parse(JSON.stringify(document)) as ProfileJson
}

function groupsByWorkspace(preferences: Record<string, unknown>): boolean {
  const organization = preferences.taskOrganization
  return isRecord(organization) && organization.groupBy === 'workspace'
}

function comparisonSettings(settings: Record<string, JsonValue>): Record<string, JsonValue> {
  const result: Record<string, JsonValue> = {}
  for (const [key, value] of Object.entries(settings)) {
    // Local synchronization metadata does not belong to the profile JSON.
    if (key === SYNC_STATE_KEY) continue
    // Os filtros de cada workspace ficam só neste computador.
    if (key === TASK_FILTERS_KEY) continue
    if (key === PREFERENCES_KEY && isRecord(value)) {
      const preferences = { ...value }
      delete preferences.workspaceMusicCustomUrl
      delete preferences.workspaceMusicCustomName
      delete preferences.workspaceBackgroundImages
      delete preferences.workspaceBackgroundImageIndex
      // The API route is installation-specific and must remain local.
      delete preferences.syncApiUrl
      delete preferences.syncEnabled
      delete preferences.syncAutoCommit
      // The backup folder and schedule belong to this installation.
      delete preferences.autoBackup
      // Versões anteriores recusam o agrupamento por workspace, então ele não vai no pacote.
      if (groupsByWorkspace(preferences)) delete preferences.taskOrganization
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

async function persistProfile(
  json: ProfileJson,
  settings: Record<string, JsonValue>
): Promise<void> {
  await atomic(async () => {
    // Clear dependents before their dependencies, mirroring the registry order.
    for (const entity of [...profileEntities].reverse()) await entity.clear()
    await database().appSetting.deleteMany()
    await database().appSetting.createMany({
      data: Object.entries(settings).map(([key, value]) => ({ key, value: jsonInput(value) }))
    })
    for (const entity of profileEntities) await entity.apply(json[entity.key])
  })
}

export async function applyProfileJson(value: unknown): Promise<ProfileImportResult> {
  const { json, settings } = await prepareProfileImport(value)
  await persistProfile(json, settings)
  const counts = Object.fromEntries(
    profileEntities.map((entity) => [entity.key, (json[entity.key] as unknown[]).length])
  ) as ProfileEntityCounts
  return {
    ...counts,
    settings: Object.keys(json.settings).length
  }
}

async function mergedSettings(
  incoming: Record<string, JsonValue>
): Promise<Record<string, JsonValue>> {
  const result: Record<string, JsonValue> = {}
  let localPreferences: unknown
  let localSyncState: JsonValue | undefined
  let localFilters: JsonValue | undefined
  for (const setting of await settingsModel.findAll()) {
    result[setting.key] = setting.value as JsonValue
    if (setting.key === PREFERENCES_KEY) localPreferences = setting.value
    if (setting.key === SYNC_STATE_KEY) localSyncState = setting.value as JsonValue
    if (setting.key === TASK_FILTERS_KEY) localFilters = setting.value as JsonValue
  }
  Object.assign(result, incoming)
  // Synchronization timestamps and the API route are local; never import them.
  if (localSyncState === undefined) delete result[SYNC_STATE_KEY]
  else result[SYNC_STATE_KEY] = localSyncState
  if (localFilters === undefined) delete result[TASK_FILTERS_KEY]
  else result[TASK_FILTERS_KEY] = localFilters
  // File-dependent preferences do not travel in the JSON; keep the local ones on import.
  if (PREFERENCES_KEY in incoming) {
    const local = isRecord(localPreferences) ? localPreferences : {}
    const merged = {
      ...local,
      ...(isRecord(incoming[PREFERENCES_KEY]) ? incoming[PREFERENCES_KEY] : {}),
      syncApiUrl:
        typeof local.syncApiUrl === 'string' ? local.syncApiUrl : DEFAULT_PREFERENCES.syncApiUrl,
      syncEnabled:
        typeof local.syncEnabled === 'boolean'
          ? local.syncEnabled
          : DEFAULT_PREFERENCES.syncEnabled,
      syncAutoCommit:
        typeof local.syncAutoCommit === 'boolean'
          ? local.syncAutoCommit
          : DEFAULT_PREFERENCES.syncAutoCommit,
      autoBackup: local.autoBackup ?? DEFAULT_PREFERENCES.autoBackup,
      ...(groupsByWorkspace(local) ? { taskOrganization: local.taskOrganization } : {})
    }
    try {
      result[PREFERENCES_KEY] = validatePreferences(merged) as unknown as JsonValue
    } catch (error) {
      throw new ApiError(
        400,
        'VALIDATION_ERROR',
        error instanceof Error ? error.message : tr('appSettingService.preferenciasInvalidas')
      )
    }
  }
  return result
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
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

export function validateProfileJson(value: unknown): ProfileJson {
  const migrated = migrateProfileRoot(value)
  const root = migrated.root
  const rootKeys = [
    'formatVersion',
    'exportedAt',
    'appVersion',
    'profile',
    'settings',
    ...PROFILE_ENTITY_KEYS
  ] as const
  onlyKeys(root, rootKeys, tr('profileMigrations.jsonDoPerfil'))
  const profile = asRecord(root.profile, tr('profileSyncService.oCampoProfileDeveSer'))
  onlyKeys(profile, ['name'], 'profile')
  const exportedAt = asDate(root.exportedAt, tr('profileSyncService.aDataDeExportacaoE'))
  const appVersion = asText(root.appVersion, 40, tr('profileSyncService.aVersaoDoAplicativoNo'))
  const profileName = asText(
    profile.name,
    MAX_PROFILE_NAME_LENGTH,
    tr('profileSyncService.oNomeDoPerfilDeve')
  )
  const context: Partial<ProfileJson> = {}
  for (const entity of profileEntities) {
    const validated = entity.validate(root[entity.key], context)
    Object.assign(context, { [entity.key]: validated })
  }
  const rawSettings = validateSettings(root.settings)
  const settings = normalizeActiveWorkspace(rawSettings, context.workspaces ?? [])
  return {
    formatVersion: PROFILE_JSON_FORMAT_VERSION,
    exportedAt,
    appVersion,
    profile: { name: profileName },
    settings,
    ...(context as Pick<ProfileJson, ProfileEntityKey>)
  }
}
