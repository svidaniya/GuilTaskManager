import { database } from './database'
import type { Tag } from '../prisma/generated/client'
import type { TagData } from '../shared/api'
export type { Tag } from '../prisma/generated/client'

export function create(data: TagData): Promise<Tag> {
  return database().tag.create({ data: { ...data } })
}

export function findAll(filters: { name?: string } = {}): Promise<Tag[]> {
  return database().tag.findMany({ where: filters, orderBy: { name: 'asc' } })
}

export function findById(id: string): Promise<Tag | null> {
  return database().tag.findUnique({ where: { id } })
}

export function update(id: string, data: Partial<TagData>): Promise<Tag> {
  return database().tag.update({ where: { id }, data: { ...data } })
}

export function remove(id: string): Promise<Tag> {
  return database().tag.delete({ where: { id } })
}
