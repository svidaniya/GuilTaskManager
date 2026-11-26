import { existsSync } from 'node:fs'
import { loadEnvFile } from 'node:process'
import { isAbsolute, join } from 'node:path'
import { homedir } from 'node:os'

export const API_HOST = '127.0.0.1'
export const API_CONNECT_SOURCE = `http://${API_HOST}:*`

export interface ApiConfig {
  host: typeof API_HOST
  port: number
  databasePath: string
  databaseUrl: string
  environment: 'development' | 'production'
  rendererOrigin: string
}

export function readApiConfig({
  isPackaged = false,
  userDataPath,
  rendererUrl
}: {
  isPackaged?: boolean
  userDataPath?: string
  rendererUrl?: string
} = {}): ApiConfig {
  if (!isPackaged && existsSync('.env')) loadEnvFile('.env')
  const portText = process.env.GUIL_API_PORT ?? '0'
  const port = Number(portText)
  if (!/^\d+$/.test(portText) || !Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error('GUIL_API_PORT deve ser um inteiro entre 0 e 65535.')
  }
  if (isPackaged && !userDataPath) throw new Error('Diretório de dados do aplicativo ausente.')
  const databasePath = join(userDataPath ?? cliUserDataPath(), 'api', 'guil.sqlite')
  return {
    host: API_HOST,
    port,
    databasePath,
    databaseUrl: `file:${databasePath.replaceAll('\\', '/')}`,
    environment: isPackaged ? 'production' : 'development',
    rendererOrigin: rendererUrl ? new URL(rendererUrl).origin : 'null'
  }
}

// The app always passes app.getPath('userData'). Only the development CLI uses this default.
function cliUserDataPath(): string {
  const override = process.env.GUIL_API_USER_DATA_PATH
  if (override) {
    if (!isAbsolute(override)) throw new Error('GUIL_API_USER_DATA_PATH deve ser absoluto.')
    return override
  }
  const appDataPath =
    process.platform === 'win32'
      ? process.env.APPDATA
      : process.platform === 'darwin'
        ? join(homedir(), 'Library', 'Application Support')
        : process.env.XDG_CONFIG_HOME || join(homedir(), '.config')
  if (!appDataPath) throw new Error('Não foi possível localizar o diretório de dados do usuário.')
  return join(appDataPath, 'guil')
}
