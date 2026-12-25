import { tr } from './i18n'
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

export function requireRecord<T>(record: T | null): T {
  if (record === null) throw new ApiError(404, 'NOT_FOUND', tr('errors.registroNaoEncontrado'))
  return record
}
