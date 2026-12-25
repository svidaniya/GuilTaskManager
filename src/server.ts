import { processDue, setNotifier, type RoutineNotice } from './services/taskRoutine.service'
import { exclusive } from './services/profileSession'
import { shutdown } from './services/profile.service'
import { AUTO_BACKUP_POLL_INTERVAL, ROUTINE_POLL_INTERVAL } from './config/api'
import { configure as configureProfiles } from './services/profile.service'
import { configure as configureProfileSync } from './services/profileSync.service'
import { configure as configureSyncTokens } from './services/syncToken.service'
import { API_JSON_LIMIT } from './config/api'
import { deployMigrations } from './models/migrations'
import express from 'express'
import * as autoBackup from './services/autoBackup.service'
import { autoCommitTick } from './services/sync.service'
import { handleError } from './controllers/errors'
import { ApiError } from './shared/apiError'
import { createServer, type Server } from 'node:http'
import { mkdir } from 'node:fs/promises'
import { dirname } from 'node:path'
import type { ApiConfig } from './config/api'
import { connectDatabase, disconnectDatabase, initializeDatabase } from './models/connection'
import { routes } from './routes'
import { tr } from './shared/i18n'

export interface LocalApi {
  baseUrl: string
  close: () => Promise<void>
}

function closeServer(server: Server): Promise<void> {
  return new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()))
    // The API serves short JSON requests; do not leave connections keeping Electron alive.
    server.closeAllConnections()
  })
}

export async function startServer(
  config: ApiConfig,
  onRoutines?: (notices: RoutineNotice[]) => void
): Promise<LocalApi> {
  configureProfiles(config)
  configureProfileSync(config)
  configureSyncTokens(config)
  autoBackup.configure(config)
  setNotifier(onRoutines)
  const api = express()
  api.use((request, response, next) => {
    const origin = request.headers.origin
    if (origin && origin !== config.rendererOrigin) {
      const error = new ApiError(403, 'FORBIDDEN_ORIGIN', tr('server.origemNaoPermitida'))
      next(error)
      return
    }
    if (origin) {
      response.setHeader('Access-Control-Allow-Origin', origin)
      response.vary('Origin')
      response.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS')
      response.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Profile-Id')
    }
    if (request.method === 'OPTIONS') {
      response.sendStatus(204)
      return
    }
    next()
  })
  api.use(express.json({ limit: API_JSON_LIMIT }))
  api.use(routes)
  api.use((_request, _response, next) => {
    next(new ApiError(404, 'NOT_FOUND', tr('server.rotaNaoEncontrada')))
  })
  api.use(handleError)

  await mkdir(dirname(config.databasePath), { recursive: true })
  try {
    await connectDatabase(config.databaseUrl)
    await deployMigrations(config)
    await initializeDatabase()
    const server = createServer(api)
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen(config.port, config.host, () => {
        server.removeListener('error', reject)
        resolve()
      })
    })
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error(tr('server.enderecoDaApiInvalido'))
    const timer = setInterval(() => {
      void exclusive(() => processDue()).catch((error) =>
        console.error('Falha ao executar rotina:', error)
      )
    }, ROUTINE_POLL_INTERVAL)
    timer.unref()
    const backupTimer = setInterval(
      () => void exclusive(autoBackup.tick),
      AUTO_BACKUP_POLL_INTERVAL
    )
    backupTimer.unref()
    const syncTimer = setInterval(() => void exclusive(autoCommitTick), AUTO_BACKUP_POLL_INTERVAL)
    syncTimer.unref()
    let closing: Promise<void> | undefined
    return {
      baseUrl: `http://${config.host}:${address.port}`,
      close: () => {
        clearInterval(timer)
        clearInterval(backupTimer)
        clearInterval(syncTimer)
        setNotifier()
        closing ??= closeServer(server).finally(() =>
          exclusive(async () => {
            await autoBackup.flush()
            await shutdown()
          })
        )
        return closing
      }
    }
  } catch (error) {
    await disconnectDatabase()
    throw error
  }
}
