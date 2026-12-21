import type { Request } from 'express'
import { ApiError } from '../shared/apiError'
import { GENERAL_WORKSPACE_ID } from '../shared/workspace'

type Parser = (value: unknown) => unknown
export function invalid(message = 'Entrada inválida.'): never {
  throw new ApiError(400, 'VALIDATION_ERROR', message)
}
export function body<T>(
  value: unknown,
  fields: Record<string, Parser>,
  required: string[] = []
): T {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid('Envie um objeto JSON.')
  const input = value as Record<string, unknown>
  for (const key of Object.keys(input))
    if (!Object.hasOwn(fields, key)) invalid(`Campo não permitido: ${key}.`)
  for (const key of required) if (!Object.hasOwn(input, key)) invalid(`Campo obrigatório: ${key}.`)
  return Object.fromEntries(
    Object.entries(input).map(([key, item]) => [key, fields[key](item)])
  ) as T
}
export function text(max: number, allowEmpty = false): (value: unknown) => string {
  return (value) => {
    if (typeof value !== 'string' || value.length > max || (!allowEmpty && !value.trim()))
      invalid('Texto inválido ou fora do limite permitido.')
    return allowEmpty ? value : value.trim()
  }
}
export function uuid(value: unknown): string {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value))
    invalid('Identificador inválido.')
  return value
}
export function workspaceId(value: unknown): string {
  if (value === GENERAL_WORKSPACE_ID) return GENERAL_WORKSPACE_ID
  return uuid(value)
}
export function integer(min = 0, max = 2147483647): (value: unknown) => number {
  return (value) => {
    if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max)
      invalid('Número inteiro fora do intervalo permitido.')
    return value
  }
}
export function boolean(value: unknown): boolean {
  if (typeof value !== 'boolean') invalid('Informe um booleano.')
  return value
}
export function date(value: unknown): Date {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-]\d{2}:[0-5]\d)$/.test(
      value
    ) ||
    !Number.isFinite(Date.parse(value))
  )
    invalid('Informe uma data ISO válida com fuso horário.')
  const day = new Date(`${value.slice(0, 10)}T00:00:00Z`)
  if (!Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== value.slice(0, 10))
    invalid('Data do calendário inválida.')
  return new Date(value)
}

export function nullable<T>(parser: (value: unknown) => T): (value: unknown) => T | null {
  return (value) => (value === null ? null : parser(value))
}
export function choice<T extends string>(values: readonly T[]): (value: unknown) => T {
  return (value) => {
    if (typeof value !== 'string' || !values.includes(value as T)) invalid('Opção inválida.')
    return value as T
  }
}
export function color(value: unknown): string {
  if (typeof value !== 'string' || !/^#[0-9a-f]{6}$/i.test(value))
    invalid('Informe uma cor hexadecimal.')
  return value.toLowerCase()
}
export function json(value: unknown): import('../shared/api').JsonValue {
  // express.json has already parsed JSON; null, arrays and scalar settings are valid.
  if (value === undefined) invalid('Valor JSON obrigatório.')
  return value as import('../shared/api').JsonValue
}
export function param(request: Request, name = 'id', parser: Parser = uuid): string {
  return parser(request.params[name]) as string
}
export function query<T>(request: Request, fields: Record<string, Parser>): T {
  return body<T>(request.query, fields)
}
