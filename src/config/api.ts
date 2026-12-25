import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { loadEnvFile } from 'node:process'
import { dirname, isAbsolute, join } from 'node:path'
import { homedir } from 'node:os'

export const API_HOST = '127.0.0.1'
export const API_CONNECT_SOURCE = `http://${API_HOST}:*`

export interface ApiConfig {
  userDataPath: string
  host: typeof API_HOST
  port: number
  databasePath: string
  databaseUrl: string
  environment: 'development' | 'production'
  rendererOrigin: string
  appVersion: string
  migrationCli: string
  migrationConfig: string
  migrationEnvironment: Record<string, string>
}

export function readApiConfig({
  isPackaged = false,
  userDataPath,
  rendererUrl,
  appPath = process.cwd()
}: {
  isPackaged?: boolean
  userDataPath?: string
  rendererUrl?: string
  appPath?: string
} = {}): ApiConfig {
  if (!isPackaged && existsSync('.env')) loadEnvFile('.env')
  const portText = process.env.GUIL_API_PORT ?? '0'
  const port = Number(portText)
  if (!/^\d+$/.test(portText) || !Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error('GUIL_API_PORT deve ser um inteiro entre 0 e 65535.')
  }
  if (isPackaged && !userDataPath) throw new Error('Diretório de dados do aplicativo ausente.')
  const dataDirectory = userDataPath ?? cliUserDataPath()
  const databasePath = join(dataDirectory, 'api', 'guil.sqlite')
  const schemaRoot = isPackaged ? join(dirname(appPath), 'prisma') : join(appPath, 'src', 'prisma')
  const migrationEnvironment: Record<string, string> = {
    GUIL_PRISMA_SCHEMA_PATH: join(schemaRoot, 'schema.prisma'),
    GUIL_PRISMA_MIGRATIONS_PATH: join(schemaRoot, 'migrations'),
    GUIL_PRISMA_DATABASE_URL: `file:${databasePath.replaceAll('\\', '/')}`
  }
  if (isPackaged) {
    const engines = join(
      dirname(appPath),
      'app.asar.unpacked',
      'node_modules',
      '@prisma',
      'engines'
    )
    const engine = existsSync(engines)
      ? readdirSync(engines).find((name) => name.startsWith('schema-engine-'))
      : undefined
    if (engine) migrationEnvironment.PRISMA_SCHEMA_ENGINE_BINARY = join(engines, engine)
  }
  return {
    userDataPath: dataDirectory,
    migrationCli: join(appPath, 'node_modules', 'prisma', 'build', 'index.js'),
    migrationConfig: isPackaged
      ? join(schemaRoot, 'prisma-runtime.config.cjs')
      : join(appPath, 'src', 'config', 'prisma-runtime.config.cjs'),
    migrationEnvironment,
    host: API_HOST,
    port,
    databasePath,
    databaseUrl: `file:${databasePath.replaceAll('\\', '/')}`,
    environment: isPackaged ? 'production' : 'development',
    rendererOrigin: rendererUrl ? new URL(rendererUrl).origin : 'null',
    appVersion: readAppVersion(appPath)
  }
}

// The app version shown in the profile JSON comes from the same package.json that is packaged.
function readAppVersion(appPath: string): string {
  let manifest: { version?: unknown }
  try {
    manifest = JSON.parse(readFileSync(join(appPath, 'package.json'), 'utf8')) as {
      version?: unknown
    }
  } catch {
    throw new Error('Não foi possível ler a versão do aplicativo em package.json.')
  }
  if (typeof manifest.version !== 'string' || !manifest.version.trim())
    throw new Error('A versão do aplicativo está ausente em package.json.')
  return manifest.version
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

export function profileRegistryPath(config: ApiConfig): string {
  return join(config.userDataPath, 'api', 'profiles.json')
}
export function profileDatabasePath(config: ApiConfig, id: string): string {
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id))
    throw new Error('Perfil inválido.')
  return join(config.userDataPath, 'api', 'profiles', `${id}.sqlite`)
}
/**
 * Tamanho máximo de uma requisição à API local. Vale para salvar um mural (que vai inteiro
 * a cada gravação) e para importar um backup. Maior: aceita murais maiores, mas cada
 * gravação deles pesa mais.
 */
export const API_JSON_LIMIT = '8mb'
export const ROUTINE_POLL_INTERVAL = 60_000
export const AUTO_BACKUP_POLL_INTERVAL = 1_000

export function selectedProfilePath(config: ApiConfig): string {
  return join(config.userDataPath, 'api', 'selected-profile.json')
}

export function profileExportPath(config: ApiConfig): string {
  return join(config.userDataPath, 'api', 'profile-export.json')
}

export function defaultBackupDirectory(config: ApiConfig): string {
  return join(config.userDataPath, 'backups')
}

export function syncTokenPath(config: ApiConfig, id: string): string {
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id))
    throw new Error('Perfil inválido.')
  return join(config.userDataPath, 'api', 'profiles', `${id}.sync-token`)
}
