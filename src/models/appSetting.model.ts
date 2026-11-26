import { database } from './database'
import type { AppSetting } from '../prisma/generated/client'
import type { AppSettingData } from '../shared/api'
export type { AppSetting } from '../prisma/generated/client'
import { jsonInput } from './json'

export function create(data: AppSettingData): Promise<AppSetting> {
  const { value, ...rest } = data
  return database().appSetting.create({ data: { ...rest, value: jsonInput(value) } })
}

export function findAll(filters: { key?: string } = {}): Promise<AppSetting[]> {
  return database().appSetting.findMany({ where: filters, orderBy: { key: 'asc' } })
}

export function findById(id: string): Promise<AppSetting | null> {
  return database().appSetting.findUnique({ where: { key: id } })
}

export function update(id: string, data: Partial<AppSettingData>): Promise<AppSetting> {
  const { value, ...rest } = data
  return database().appSetting.update({
    where: { key: id },
    data: { ...rest, ...(value !== undefined ? { value: jsonInput(value) } : {}) }
  })
}

export function remove(id: string): Promise<AppSetting> {
  return database().appSetting.delete({ where: { key: id } })
}
