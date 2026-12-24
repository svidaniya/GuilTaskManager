import { SYNC_REQUEST_TIMEOUT_MS, SYNC_STATUS_TIMEOUT_MS } from '../config/sync'
import { ApiError } from '../shared/apiError'
import { isValidSyncToken } from '../shared/sync'

interface RequestOptions {
  method?: string
  token?: string
  body?: unknown
  timeout?: number
}

function invalidResponse(): ApiError {
  return new ApiError(
    502,
    'SYNC_API_ERROR',
    'A API de sincronização devolveu uma resposta inválida.'
  )
}

function retryAfterText(response: Response): string {
  const raw = response.headers.get('retry-after')
  const seconds = raw && /^\d+$/.test(raw) ? Number(raw) : null
  if (!seconds) return 'alguns instantes'
  if (seconds >= 60) {
    const minutes = Math.ceil(seconds / 60)
    return `${minutes} ${minutes === 1 ? 'minuto' : 'minutos'}`
  }
  return `${seconds} ${seconds === 1 ? 'segundo' : 'segundos'}`
}

function responseError(response: Response): ApiError {
  if (response.status === 401)
    return new ApiError(
      401,
      'SYNC_UNAUTHORIZED',
      'Token inválido ou removido no servidor. Desacople ou apague o token.'
    )
  if (response.status === 413)
    return new ApiError(
      413,
      'SYNC_PACKAGE_TOO_LARGE',
      'O pacote de sincronização excede o limite da API.'
    )
  if (response.status === 429)
    return new ApiError(
      429,
      'SYNC_RATE_LIMITED',
      `Muitas tentativas na API de sincronização. Tente novamente em ${retryAfterText(response)}.`
    )
  if (response.status === 404)
    return new ApiError(
      502,
      'SYNC_API_ERROR',
      'A rota da API de sincronização não foi encontrada. Confira a URL configurada.'
    )
  if (response.status === 400 || response.status === 422)
    return new ApiError(502, 'SYNC_API_ERROR', 'A API de sincronização recusou o pacote enviado.')
  return new ApiError(
    502,
    'SYNC_API_ERROR',
    `A API de sincronização respondeu com erro (HTTP ${response.status}).`
  )
}

async function request(
  baseUrl: string,
  path: string,
  options: RequestOptions = {}
): Promise<unknown> {
  const headers: Record<string, string> = {}
  if (options.token) headers.Authorization = `Bearer ${options.token}`
  if (options.body !== undefined) headers['Content-Type'] = 'application/json'
  let response: Response
  try {
    response = await fetch(`${baseUrl}${path}`, {
      method: options.method ?? 'GET',
      headers,
      ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
      signal: AbortSignal.timeout(options.timeout ?? SYNC_REQUEST_TIMEOUT_MS)
    })
  } catch {
    throw new ApiError(
      503,
      'SYNC_OFFLINE',
      'Não foi possível conectar à API de sincronização. Verifique a rota e a conexão.'
    )
  }
  if (response.status === 204) return null
  let text: string
  try {
    text = await response.text()
  } catch {
    throw new ApiError(
      503,
      'SYNC_OFFLINE',
      'A conexão com a API de sincronização foi interrompida. Tente novamente.'
    )
  }
  if (!response.ok) throw responseError(response)
  if (!text) return null
  try {
    return JSON.parse(text) as unknown
  } catch {
    throw invalidResponse()
  }
}

function asObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalidResponse()
  return value as Record<string, unknown>
}

function optionalString(value: unknown): string | null {
  if (value === null) return null
  if (typeof value !== 'string') throw invalidResponse()
  return value
}

export async function health(baseUrl: string): Promise<boolean> {
  const data = asObject(await request(baseUrl, '/health', { timeout: SYNC_STATUS_TIMEOUT_MS }))
  return data.status === 'ok'
}

export async function help(baseUrl: string): Promise<string> {
  const data = asObject(await request(baseUrl, '/help', { timeout: SYNC_STATUS_TIMEOUT_MS }))
  if (typeof data.detail !== 'string') throw invalidResponse()
  return data.detail
}

/** Intervalo recomendado pelo servidor, ou `null` quando ele não informa um válido. */
export async function autoRefresh(baseUrl: string): Promise<number | null> {
  const data = asObject(await request(baseUrl, '/about', { timeout: SYNC_STATUS_TIMEOUT_MS }))
  const seconds = data.auto_refresh
  return typeof seconds === 'number' && seconds >= 1 ? Math.min(Math.round(seconds), 3600) : null
}

export async function lastCommit(baseUrl: string, token: string): Promise<string | null> {
  const data = asObject(
    await request(baseUrl, '/last_commit', { token, timeout: SYNC_STATUS_TIMEOUT_MS })
  )
  return optionalString(data.last_commit)
}

export async function createToken(baseUrl: string): Promise<string> {
  const data = asObject(await request(baseUrl, '/tokens', { method: 'POST' }))
  if (!isValidSyncToken(data.token)) throw invalidResponse()
  return data.token
}

export async function deleteToken(baseUrl: string, token: string): Promise<void> {
  await request(baseUrl, '/tokens', { method: 'DELETE', token })
}

export async function commit(baseUrl: string, token: string, packageText: string): Promise<string> {
  const data = asObject(
    await request(baseUrl, '/data', { method: 'POST', token, body: { data: packageText } })
  )
  if (typeof data.updated_at !== 'string') throw invalidResponse()
  return data.updated_at
}

export async function pull(
  baseUrl: string,
  token: string
): Promise<{ data: string | null; updatedAt: string | null }> {
  const data = asObject(await request(baseUrl, '/data', { token }))
  return { data: optionalString(data.data), updatedAt: optionalString(data.updated_at) }
}
