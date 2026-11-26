import type { ProfileImportResult } from './profileSync'

export const DEFAULT_SYNC_API_URL = 'https://guil-sync-server.vercel.app'
export const SYNC_STATE_KEY = 'sync.state'
export const SYNC_TOKEN_MIN_LENGTH = 43
export const SYNC_TOKEN_MAX_LENGTH = 512

export interface SyncState {
  lastCommitAt: string | null
  lastPullAt: string | null
}

export interface SyncStatus {
  hasToken: boolean
  tokenStorageAvailable: boolean
  tokenStorageError: string | null
  apiUrl: string
  online: boolean
  help: string | null
  serverLastCommitAt: string | null
  lastCommitAt: string | null
  lastPullAt: string | null
}

export interface SyncTokenResponse {
  token: string
}

export interface SyncApiProbe {
  apiUrl: string
  online: boolean
  message: string
  help: string | null
}

export interface SyncActionResult {
  ok: boolean
}

export interface SyncCommitResult {
  lastCommitAt: string
  serverUpdatedAt: string
}

export interface SyncPullResult {
  applied: boolean
  summary: ProfileImportResult | null
  profileName: string | null
  serverUpdatedAt: string | null
}

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]'])

/**
 * Aceita http:// apenas para localhost e exige https:// fora dele.
 * A URL base não pode conter credenciais, query ou fragmento.
 */
export function normalizeSyncApiUrl(value: unknown): string {
  if (typeof value !== 'string' || !value.trim())
    throw new Error('Informe a rota da API de sincronização.')
  let url: URL
  try {
    url = new URL(value.trim())
  } catch {
    throw new Error('A rota da API de sincronização é inválida.')
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:')
    throw new Error('A rota da API deve usar http:// (localhost) ou https://.')
  if (url.protocol === 'http:' && !LOCAL_HOSTS.has(url.hostname))
    throw new Error('Use https:// para uma API que não esteja em localhost.')
  if (url.username || url.password)
    throw new Error('A rota da API não pode conter usuário ou senha.')
  if (url.search || url.hash)
    throw new Error('A rota da API não pode conter query string ou fragmento.')
  const path = url.pathname === '/' ? '' : url.pathname.replace(/\/+$/, '')
  return `${url.origin}${path}`
}

export function isValidSyncToken(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length >= SYNC_TOKEN_MIN_LENGTH &&
    value.length <= SYNC_TOKEN_MAX_LENGTH &&
    /^[A-Za-z0-9_-]+$/.test(value)
  )
}

export function normalizeSyncToken(value: unknown): string {
  if (typeof value !== 'string') throw new Error('O token é inválido.')
  const token = value.trim()
  if (!isValidSyncToken(token)) throw new Error('O token é inválido.')
  return token
}
