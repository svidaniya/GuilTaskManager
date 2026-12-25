import { atomic } from '../models/database'
import * as model from '../models/appSetting.model'
import type { AppSetting } from '../models/appSetting.model'
import type { AppSettingData, JsonValue } from '../shared/api'
import { ApiError, requireRecord } from '../shared/apiError'
import { PREFERENCES_KEY, validatePreferences } from '../shared/preferences'
import { tr } from '../shared/i18n'

function validated(data: Partial<AppSettingData>, key: string): Partial<AppSettingData> {
  if (key !== PREFERENCES_KEY || data.value === undefined) return data
  try {
    return { ...data, value: validatePreferences(data.value) as unknown as JsonValue }
  } catch (error) {
    throw new ApiError(
      400,
      'VALIDATION_ERROR',
      error instanceof Error ? error.message : tr('appSettingService.preferenciasInvalidas')
    )
  }
}
export function findAll(filters: Parameters<typeof model.findAll>[0] = {}): Promise<AppSetting[]> {
  return model.findAll(filters)
}
export async function findById(id: string): Promise<AppSetting> {
  return requireRecord(await model.findById(id))
}
export function create(data: AppSettingData): Promise<AppSetting> {
  return model.create(validated(data, data.key) as AppSettingData)
}
export async function update(id: string, data: Partial<AppSettingData>): Promise<AppSetting> {
  const current = await findById(id)
  const input = {
    ...data,
    value: data.value === undefined ? (current.value as JsonValue) : data.value
  }
  return model.update(id, validated(input, data.key ?? id))
}
export async function remove(id: string): Promise<AppSetting> {
  await findById(id)
  return model.remove(id)
}

export function setValue(key: string, value: JsonValue): Promise<AppSetting> {
  return atomic(async () =>
    (await model.findById(key)) ? update(key, { value }) : create({ key, value })
  )
}
