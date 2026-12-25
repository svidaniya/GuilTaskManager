import type { ProfileImportResult } from './profileSync'
import type { ProfileEntityKey } from './profileEntities'

export const DEFAULT_SYNC_API_URL = 'https://guil-sync-server.vercel.app'
export const SYNC_STATE_KEY = 'sync.state'
export const SYNC_TOKEN_MIN_LENGTH = 43
export const SYNC_TOKEN_MAX_LENGTH = 512

export interface SyncState {
  lastCommitAt: string | null
  lastPullAt: string | null
  lastServerCommitAt?: string | null
}

/** Intervalo entre as conferências quando o servidor não recomenda um. */
export const SYNC_DEFAULT_REFRESH_SECONDS = 60

/** Tempo mínimo entre envios automáticos quando o servidor não informa um. */
export const SYNC_DEFAULT_AUTO_COMMIT_SECONDS = 60

export interface SyncStatus {
  /** Tempo mínimo entre envios automáticos, informado pelo servidor em `/about`. */
  autoCommitSeconds: number
  /** Intervalo entre as conferências, recomendado pelo servidor em `/about`. */
  refreshSeconds: number
  hasToken: boolean
  tokenStorageAvailable: boolean
  tokenStorageError: string | null
  apiUrl: string
  online: boolean
  help: string | null
  serverLastCommitAt: string | null
  lastCommitAt: string | null
  lastPullAt: string | null
  lastServerCommitAt?: string | null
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
  unchanged: boolean
  lastCommitAt: string | null
  serverUpdatedAt: string | null
  /** Tamanho do pacote enviado, já comprimido e criptografado; ausente se nada foi enviado. */
  sentBytes?: number
}

/** "820 KB" ou "3,2 MB", para mostrar quanto foi enviado. */
export function formatSyncSize(bytes: number): string {
  if (bytes < 1024 ** 2) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / 1024 ** 2).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`
}

export interface SyncPullResult {
  applied: boolean
  summary: ProfileImportResult | null
  profileName: string | null
  serverUpdatedAt: string | null
}

export type SyncDiffGroupKey = ProfileEntityKey | 'settings'

export interface SyncDiffItem {
  id: string
  label: string
  fields?: string[]
}

export interface SyncDiffGroup {
  key: SyncDiffGroupKey
  label: string
  added: SyncDiffItem[]
  removed: SyncDiffItem[]
  updated: SyncDiffItem[]
  unchanged: number
}

export interface SyncPullDiffTotals {
  added: number
  removed: number
  updated: number
  unchanged: number
}

export interface SyncPullPreview {
  hasRemoteData: boolean
  profileName: string | null
  serverUpdatedAt: string | null
  hasChanges: boolean
  groups: SyncDiffGroup[]
  totals: SyncPullDiffTotals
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

function parseSyncTimestamp(value: string | null | undefined): number | null {
  if (!value) return null
  const ms = Date.parse(value)
  return Number.isFinite(ms) ? ms : null
}

/**
 * Indica se há um commit no servidor mais recente que a última sincronização conhecida deste perfil.
 */
export function isSyncOutOfDate(
  status: Pick<
    SyncStatus,
    | 'hasToken'
    | 'online'
    | 'tokenStorageError'
    | 'serverLastCommitAt'
    | 'lastCommitAt'
    | 'lastPullAt'
    | 'lastServerCommitAt'
  >
): boolean {
  if (!status.hasToken || !status.online || status.tokenStorageError) return false
  if (!status.serverLastCommitAt) return false

  const serverTime = parseSyncTimestamp(status.serverLastCommitAt)
  const syncedServerTime = parseSyncTimestamp(status.lastServerCommitAt)
  if (syncedServerTime !== null) {
    if (serverTime !== null) return serverTime > syncedServerTime
    return status.serverLastCommitAt !== status.lastServerCommitAt
  }

  // Fallback para estados antigos salvos antes de `lastServerCommitAt` existir.
  const localTimes = [
    parseSyncTimestamp(status.lastPullAt),
    parseSyncTimestamp(status.lastCommitAt)
  ].filter((time): time is number => time !== null)
  if (localTimes.length === 0 || serverTime === null) return true
  return serverTime > Math.max(...localTimes)
}
