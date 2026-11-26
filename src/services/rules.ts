import { ApiError, requireRecord } from '../shared/apiError'
import * as tags from '../models/tag.model'
import { MAX_TAGS_PER_TASK } from '../shared/config'

export function conflict(message: string): never {
  throw new ApiError(409, 'CONFLICT', message)
}
export function rule(condition: unknown, message: string): asserts condition {
  if (!condition) throw new ApiError(400, 'VALIDATION_ERROR', message)
}
export function dateRange(start?: Date | null, end?: Date | null): void {
  rule(!start || !end || end >= start, 'O término deve ser posterior ou igual ao início.')
}
export function uniqueName(records: { name: string }[], name: string, previous?: string): void {
  if (
    records.some(
      (record) =>
        record.name !== previous && record.name.toLocaleLowerCase() === name.toLocaleLowerCase()
    )
  )
    conflict('Já existe um registro com esse nome.')
}
export async function existingTags(ids: string[]): Promise<void> {
  rule(new Set(ids).size === ids.length, 'Não repita tags.')
  rule(
    Number(MAX_TAGS_PER_TASK) === 0 || ids.length <= MAX_TAGS_PER_TASK,
    `O limite por tarefa é ${MAX_TAGS_PER_TASK} tags.`
  )
  for (const id of ids) requireRecord(await tags.findById(id))
}
