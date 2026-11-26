import { existsSync } from 'node:fs'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { syncTokenPath, type ApiConfig } from '../config/api'
import { ApiError } from '../shared/apiError'

export interface SafeStorageAdapter {
  isAvailable(): boolean
  encrypt(text: string): Buffer
  decrypt(encrypted: Buffer): string
}

let config: ApiConfig
let adapter: SafeStorageAdapter | undefined

export function configure(value: ApiConfig): void {
  config = value
}

export function setSafeStorage(value: SafeStorageAdapter | undefined): void {
  adapter = value
}

export function isAvailable(): boolean {
  try {
    return adapter?.isAvailable() ?? false
  } catch {
    return false
  }
}

function available(): SafeStorageAdapter {
  try {
    if (adapter?.isAvailable()) return adapter
  } catch {
    // Deliberately falls through to the clear API error below.
  }
  throw new ApiError(
    503,
    'SAFE_STORAGE_UNAVAILABLE',
    'O armazenamento seguro do sistema não está disponível para guardar o token.'
  )
}

export function exists(profileId: string): boolean {
  return existsSync(syncTokenPath(config, profileId))
}

export async function read(profileId: string): Promise<string | null> {
  const path = syncTokenPath(config, profileId)
  if (!existsSync(path)) return null
  const store = available()
  try {
    return store.decrypt(await readFile(path))
  } catch (error) {
    if (error instanceof ApiError) throw error
    throw new ApiError(
      500,
      'SYNC_TOKEN_UNREADABLE',
      'Não foi possível ler o token salvo. Desacople e acople novamente.'
    )
  }
}

export async function write(profileId: string, token: string): Promise<void> {
  const store = available()
  const path = syncTokenPath(config, profileId)
  let encrypted: Buffer
  try {
    encrypted = store.encrypt(token)
  } catch {
    throw new ApiError(
      500,
      'SYNC_TOKEN_WRITE_FAILED',
      'Não foi possível proteger o token no sistema.'
    )
  }
  await mkdir(dirname(path), { recursive: true })
  await writeFile(`${path}.tmp`, encrypted, { mode: 0o600 })
  await rename(`${path}.tmp`, path)
}

export async function remove(profileId: string): Promise<void> {
  await rm(syncTokenPath(config, profileId), { force: true })
}
