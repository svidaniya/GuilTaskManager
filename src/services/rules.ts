import { ApiError, requireRecord } from '../shared/apiError'
import * as tags from '../models/tag.model'
import { MAX_TAGS_PER_TASK } from '../shared/config'
import { tr } from '../shared/i18n'

export function conflict(message: string): never {
  throw new ApiError(409, 'CONFLICT', message)
}
export function rule(condition: unknown, message: string): asserts condition {
  if (!condition) throw new ApiError(400, 'VALIDATION_ERROR', message)
}
export function dateRange(start?: Date | null, end?: Date | null): void {
  rule(!start || !end || end >= start, tr('rules.oTerminoDeveSerPosterior'))
}
export function uniqueName(records: { name: string }[], name: string, previous?: string): void {
  if (
    records.some(
      (record) =>
        record.name !== previous && record.name.toLocaleLowerCase() === name.toLocaleLowerCase()
    )
  )
    conflict(tr('rules.jaExisteUmRegistroCom'))
}
export async function existingTags(ids: string[]): Promise<void> {
  rule(new Set(ids).size === ids.length, tr('profileValidation.naoRepitaTags'))
  rule(
    Number(MAX_TAGS_PER_TASK) === 0 || ids.length <= MAX_TAGS_PER_TASK,
    tr('rules.oLimitePorTarefaE', { MAX_TAGS_PER_TASK })
  )
  for (const id of ids) requireRecord(await tags.findById(id))
}
