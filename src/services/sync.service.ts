import { SYNC_SERVER_INFO_CACHE_MS } from '../config/sync'
import { SYNC_DEFAULT_AUTO_COMMIT_SECONDS, SYNC_DEFAULT_REFRESH_SECONDS } from '../shared/sync'
import * as settingsModel from '../models/appSetting.model'
import { ApiError } from '../shared/apiError'
import type { JsonValue } from '../shared/api'
import { DEFAULT_PREFERENCES, PREFERENCES_KEY, validatePreferences } from '../shared/preferences'
import {
  SYNC_STATE_KEY,
  type SyncCommitResult,
  type SyncPullPreview,
  type SyncPullResult,
  type SyncState,
  type SyncStatus,
  type SyncApiProbe,
  isSyncOutOfDate,
  normalizeSyncApiUrl,
  normalizeSyncToken
} from '../shared/sync'
import * as cryptoService from './crypto.service'
import * as profileSync from './profileSync.service'
import * as settingsService from './appSetting.service'
import { activeProfileId } from './profileSession'
import { diffProfileJson, sameProfileContent } from './syncDiff'
import * as syncApi from './syncApi.service'
import { contentHash } from './autoBackup.service'
import * as profilesModel from '../models/profile.model'
import * as syncTokens from './syncToken.service'

function currentProfile(): string {
  const id = activeProfileId()
  if (!id)
    throw new ApiError(409, 'PROFILE_CHANGED', 'Selecione o perfil novamente para continuar.')
  return id
}

async function apiUrl(): Promise<string> {
  const record = await settingsModel.findById(PREFERENCES_KEY)
  if (!record) return DEFAULT_PREFERENCES.syncApiUrl
  try {
    return validatePreferences(record.value).syncApiUrl
  } catch (error) {
    throw new ApiError(
      500,
      'PREFERENCES_INVALID',
      error instanceof Error ? error.message : 'As preferências do perfil estão inválidas.'
    )
  }
}

function readState(value: unknown): SyncState {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    return { lastCommitAt: null, lastPullAt: null, lastServerCommitAt: null }
  const record = value as Record<string, unknown>
  return {
    lastCommitAt: typeof record.lastCommitAt === 'string' ? record.lastCommitAt : null,
    lastPullAt: typeof record.lastPullAt === 'string' ? record.lastPullAt : null,
    lastServerCommitAt:
      typeof record.lastServerCommitAt === 'string' ? record.lastServerCommitAt : null
  }
}

async function currentState(): Promise<SyncState> {
  return readState((await settingsModel.findById(SYNC_STATE_KEY))?.value)
}

async function updateState(patch: Partial<SyncState>): Promise<SyncState> {
  const next: SyncState = { ...(await currentState()), ...patch }
  await settingsService.setValue(SYNC_STATE_KEY, next as unknown as JsonValue)
  return next
}

async function resetState(): Promise<void> {
  await updateState({ lastCommitAt: null, lastPullAt: null, lastServerCommitAt: null })
}

function tokenError(error: unknown): never {
  throw new ApiError(
    400,
    'VALIDATION_ERROR',
    error instanceof Error ? error.message : 'O token é inválido.'
  )
}

async function requireToken(): Promise<{ profileId: string; token: string }> {
  const profileId = currentProfile()
  if (!syncTokens.isAvailable())
    throw new ApiError(
      503,
      'SAFE_STORAGE_UNAVAILABLE',
      'O armazenamento seguro do sistema não está disponível para guardar o token.'
    )
  const token = await syncTokens.read(profileId)
  if (!token)
    throw new ApiError(409, 'SYNC_TOKEN_MISSING', 'Nenhum token de sincronização está acoplado.')
  return { profileId, token }
}

function incomingProfileName(value: unknown): string | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const profile = (value as Record<string, unknown>).profile
  if (!profile || typeof profile !== 'object' || Array.isArray(profile)) return null
  const name = (profile as Record<string, unknown>).name
  return typeof name === 'string' ? name : null
}

const serverInfo = new Map<string, { at: number; value: Promise<unknown> }>()

// Falhas não ficam guardadas: a próxima conferência tenta de novo.
function cachedInfo<T>(key: string, read: () => Promise<T>): Promise<T> {
  const cached = serverInfo.get(key)
  if (cached && Date.now() - cached.at < SYNC_SERVER_INFO_CACHE_MS)
    return cached.value as Promise<T>
  const value = read()
  serverInfo.set(key, { at: Date.now(), value })
  value.catch(() => serverInfo.delete(key))
  return value
}

export async function status(): Promise<SyncStatus> {
  const profileId = currentProfile()
  const url = await apiUrl()
  const state = await currentState()
  const storageAvailable = syncTokens.isAvailable()
  const hasToken = syncTokens.exists(profileId)
  let token: string | null = null
  let storageError: string | null = null
  if (!storageAvailable) {
    storageError = 'O armazenamento seguro do sistema não está disponível para o token.'
  } else {
    try {
      token = await syncTokens.read(profileId)
    } catch (error) {
      storageError = error instanceof Error ? error.message : 'Não foi possível ler o token salvo.'
    }
  }
  const [healthResult, helpResult, , lastCommitResult] = await Promise.allSettled([
    syncApi.health(url),
    cachedInfo(`help ${url}`, () => syncApi.help(url)),
    syncApi.about(url),
    token ? syncApi.lastCommit(url, token) : Promise.resolve(null)
  ])
  // Lido depois da consulta, que pode ter trazido intervalos novos.
  const about = await syncApi.about(url).catch(() => null)
  return {
    hasToken,
    tokenStorageAvailable: storageAvailable,
    tokenStorageError: storageError,
    apiUrl: url,
    online: healthResult.status === 'fulfilled' && healthResult.value,
    help: helpResult.status === 'fulfilled' ? helpResult.value : null,
    refreshSeconds: about?.refreshSeconds ?? SYNC_DEFAULT_REFRESH_SECONDS,
    autoCommitSeconds: about?.autoCommitSeconds ?? SYNC_DEFAULT_AUTO_COMMIT_SECONDS,
    serverLastCommitAt: lastCommitResult.status === 'fulfilled' ? lastCommitResult.value : null,
    lastCommitAt: state.lastCommitAt,
    lastPullAt: state.lastPullAt,
    lastServerCommitAt: state.lastServerCommitAt ?? null
  }
}

export async function testApi(value: string): Promise<SyncApiProbe> {
  let url: string
  try {
    url = normalizeSyncApiUrl(value)
  } catch (error) {
    throw new ApiError(
      400,
      'VALIDATION_ERROR',
      error instanceof Error ? error.message : 'Rota inválida.'
    )
  }
  // Read only public endpoints; never send the current token to another server.
  try {
    const online = await syncApi.health(url)
    const help = online
      ? await syncApi.help(url).catch((error: unknown) => {
          if (error instanceof ApiError && error.status === 429) throw error
          return null
        })
      : null
    return {
      apiUrl: url,
      online,
      help,
      message: online ? 'API online. Conexão verificada.' : 'A API não confirmou que está online.'
    }
  } catch (error) {
    if (error instanceof ApiError && error.status === 429) throw error
    return {
      apiUrl: url,
      online: false,
      help: null,
      message: error instanceof Error ? error.message : 'Não foi possível conectar à API.'
    }
  }
}

export async function createToken(): Promise<{ token: string }> {
  const profileId = currentProfile()
  if (!syncTokens.isAvailable())
    throw new ApiError(
      503,
      'SAFE_STORAGE_UNAVAILABLE',
      'O armazenamento seguro do sistema não está disponível para guardar o token.'
    )
  if (syncTokens.exists(profileId))
    throw new ApiError(
      409,
      'SYNC_TOKEN_EXISTS',
      'Já existe um token acoplado. Desacople antes de criar outro.'
    )
  const url = await apiUrl()
  const token = await syncApi.createToken(url)
  try {
    await syncTokens.write(profileId, token)
  } catch (error) {
    await syncApi.deleteToken(url, token).catch(() => undefined)
    throw error
  }
  await resetState().catch(() => undefined)
  return { token }
}

export async function attachToken(value: unknown): Promise<{ ok: true }> {
  const profileId = currentProfile()
  if (!syncTokens.isAvailable())
    throw new ApiError(
      503,
      'SAFE_STORAGE_UNAVAILABLE',
      'O armazenamento seguro do sistema não está disponível para guardar o token.'
    )
  if (syncTokens.exists(profileId))
    throw new ApiError(
      409,
      'SYNC_TOKEN_EXISTS',
      'Já existe um token acoplado. Desacople antes de acoplar outro.'
    )
  let token: string
  try {
    token = normalizeSyncToken(value)
  } catch (error) {
    return tokenError(error)
  }
  const url = await apiUrl()
  await syncApi.lastCommit(url, token)
  await syncTokens.write(profileId, token)
  await resetState().catch(() => undefined)
  return { ok: true }
}

export async function detachToken(): Promise<{ ok: true }> {
  const profileId = currentProfile()
  await syncTokens.remove(profileId)
  await resetState().catch(() => undefined)
  return { ok: true }
}

export async function deleteRemoteToken(): Promise<{ ok: true }> {
  const { profileId, token } = await requireToken()
  const url = await apiUrl()
  await syncApi.deleteToken(url, token)
  await syncTokens.remove(profileId)
  await resetState().catch(() => undefined)
  return { ok: true }
}

export async function revealToken(): Promise<{ token: string }> {
  const { token } = await requireToken()
  return { token }
}

async function readRemoteForComparison(
  url: string,
  token: string
): Promise<{ payload: unknown | null; updatedAt: string | null }> {
  const remote = await syncApi.pull(url, token)
  if (remote.data === null) return { payload: null, updatedAt: remote.updatedAt }
  try {
    const clear = cryptoService.decrypt(remote.data, token)
    return { payload: JSON.parse(clear) as unknown, updatedAt: remote.updatedAt }
  } catch {
    // A corrupt or unreadable remote package must not block overwriting it with local data.
    return { payload: null, updatedAt: remote.updatedAt }
  }
}

export async function commit(): Promise<SyncCommitResult> {
  return send()
}

async function send(base?: string | null): Promise<SyncCommitResult> {
  const { token } = await requireToken()
  const url = await apiUrl()
  const json = await profileSync.buildProfileJson()
  const remote = await readRemoteForComparison(url, token)
  if (remote.payload !== null) {
    try {
      const incoming = await profileSync.previewProfileJson(remote.payload)
      if (sameProfileContent(json, incoming)) {
        const state = await currentState()
        const serverUpdatedAt = remote.updatedAt ?? state.lastServerCommitAt ?? null
        if (remote.updatedAt) {
          await updateState({ lastServerCommitAt: remote.updatedAt }).catch(() => undefined)
        }
        return { unchanged: true, lastCommitAt: state.lastCommitAt, serverUpdatedAt }
      }
    } catch {
      // An unsupported or invalid remote package is overwritten by the normal commit below.
    }
  }
  const packageText = cryptoService.encrypt(JSON.stringify(json), token)
  onActivity?.(true)
  let serverUpdatedAt: string
  try {
    serverUpdatedAt = await syncApi.commit(url, token, packageText, base)
  } finally {
    onActivity?.(false)
  }
  const lastCommitAt = new Date().toISOString()
  await updateState({ lastCommitAt, lastServerCommitAt: serverUpdatedAt }).catch(() => undefined)
  // O pacote é texto base64url: cada caractere é um byte enviado.
  return { unchanged: false, lastCommitAt, serverUpdatedAt, sentBytes: packageText.length }
}

let onActivity: ((active: boolean) => void) | undefined

export function setActivityListener(listener?: (active: boolean) => void): void {
  onActivity = listener
}

// Depois de uma falha (servidor fora do ar, limite de requisições), evita insistir a cada segundo.
const AUTO_COMMIT_RETRY_MS = 60_000

interface AutoState {
  changed: boolean
  triedAt: number
  retryAt: number
  sentHash: string | null
}

// Só em memória: ao reabrir o app, a primeira conferência compara com o servidor.
const autoStates = new Map<string, AutoState>()

function autoState(profileId: string): AutoState {
  const state = autoStates.get(profileId) ?? {
    changed: true,
    triedAt: 0,
    retryAt: 0,
    sentHash: null
  }
  autoStates.set(profileId, state)
  return state
}

export function markChanged(): void {
  const profileId = activeProfileId()
  if (profileId) autoState(profileId).changed = true
}

// Deve rodar dentro de `exclusive`, como qualquer outro trabalho no banco.
async function sendDue(): Promise<void> {
  const profileId = activeProfileId()
  if (!profileId || !profilesModel.selected()) return
  const state = autoState(profileId)
  if (!state.changed || Date.now() < state.retryAt) return
  const preferences = validatePreferences(
    (await settingsModel.findById(PREFERENCES_KEY))?.value ?? DEFAULT_PREFERENCES
  )
  if (!preferences.syncEnabled || !preferences.syncAutoCommit) return
  if (!syncTokens.exists(profileId)) return
  const url = await apiUrl()
  const about = await syncApi.about(url)
  const wait = about.autoCommitSeconds ?? SYNC_DEFAULT_AUTO_COMMIT_SECONDS
  if (Date.now() - state.triedAt < wait * 1000) return
  const hash = contentHash(await profileSync.buildProfileJson())
  if (hash === state.sentHash) {
    state.changed = false
    return
  }
  state.triedAt = Date.now()
  const { token } = await requireToken()
  const serverLastCommitAt = await syncApi.lastCommit(url, token)
  const known = await currentState()
  // Desatualizado: fica pendente até a pessoa receber os dados ou enviar por cima.
  if (
    isSyncOutOfDate({
      ...known,
      hasToken: true,
      online: true,
      tokenStorageError: null,
      serverLastCommitAt
    })
  )
    return
  await send(about.autoCommitSeconds ? serverLastCommitAt : undefined)
  state.changed = false
  state.sentHash = hash
}

/** Envia as mudanças pendentes, se já puder. Nunca lança. */
export async function autoCommitTick(): Promise<void> {
  try {
    await sendDue()
  } catch (error) {
    const profileId = activeProfileId()
    if (profileId) autoState(profileId).retryAt = Date.now() + AUTO_COMMIT_RETRY_MS
    console.error('Falha no envio automático:', error)
  }
}

async function fetchRemoteProfile(
  url: string,
  token: string
): Promise<{ payload: unknown | null; updatedAt: string | null }> {
  const remote = await syncApi.pull(url, token)
  if (remote.data === null) return { payload: null, updatedAt: remote.updatedAt }
  const clear = cryptoService.decrypt(remote.data, token)
  let payload: unknown
  try {
    payload = JSON.parse(clear) as unknown
  } catch {
    throw new ApiError(
      400,
      'SYNC_INVALID_PACKAGE',
      'O JSON recebido da sincronização é inválido. Nenhum dado foi alterado.'
    )
  }
  return { payload, updatedAt: remote.updatedAt }
}

export async function previewPull(): Promise<SyncPullPreview> {
  const { token } = await requireToken()
  const url = await apiUrl()
  const remote = await fetchRemoteProfile(url, token)
  if (remote.payload === null) {
    return {
      hasRemoteData: false,
      profileName: null,
      serverUpdatedAt: remote.updatedAt,
      hasChanges: false,
      groups: [],
      totals: { added: 0, removed: 0, updated: 0, unchanged: 0 }
    }
  }
  const incoming = await profileSync.previewProfileJson(remote.payload)
  const current = await profileSync.buildProfileJson()
  const { groups, totals } = diffProfileJson(current, incoming)
  const hasChanges = totals.added + totals.removed + totals.updated > 0
  // Mesmo conteúdo: não há o que receber, então este computador já está em dia com essa versão.
  if (!hasChanges && remote.updatedAt)
    await updateState({ lastServerCommitAt: remote.updatedAt }).catch(() => undefined)
  return {
    hasRemoteData: true,
    profileName: incomingProfileName(remote.payload),
    serverUpdatedAt: remote.updatedAt,
    hasChanges,
    groups,
    totals
  }
}

export async function pull(): Promise<SyncPullResult> {
  const { token } = await requireToken()
  const url = await apiUrl()
  const remote = await fetchRemoteProfile(url, token)
  if (remote.payload === null)
    return { applied: false, summary: null, profileName: null, serverUpdatedAt: remote.updatedAt }
  const summary = await profileSync.applyProfileJson(remote.payload)
  const lastPullAt = new Date().toISOString()
  await updateState({ lastPullAt, lastServerCommitAt: remote.updatedAt }).catch(() => undefined)
  return {
    applied: true,
    summary,
    profileName: incomingProfileName(remote.payload),
    serverUpdatedAt: remote.updatedAt
  }
}
