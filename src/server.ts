import { deployMigrations } from './models/migrations'
import express from 'express'
import { handleError } from './controllers/errors'
import { ApiError } from './shared/apiError'
import { createServer, type Server } from 'node:http'
import { mkdir } from 'node:fs/promises'
import { dirname } from 'node:path'
import type { ApiConfig } from './config/api'
import { connectDatabase, disconnectDatabase, initializeDatabase } from './models/connection'
import { routes } from './routes'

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

export async function startServer(config: ApiConfig): Promise<LocalApi> {
  const api = express()
  api.use((request, response, next) => {
    const origin = request.headers.origin
    if (origin && origin !== config.rendererOrigin) {
      const error = new ApiError(403, 'FORBIDDEN_ORIGIN', 'Origem não permitida.')
      next(error)
      return
    }
    if (origin) {
      response.setHeader('Access-Control-Allow-Origin', origin)
      response.vary('Origin')
      response.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS')
      response.setHeader('Access-Control-Allow-Headers', 'Content-Type')
    }
    if (request.method === 'OPTIONS') {
      response.sendStatus(204)
      return
    }
    next()
  })
  api.use(express.json())
  api.use(routes)
  api.use((_request, _response, next) => {
    next(new ApiError(404, 'NOT_FOUND', 'Rota não encontrada.'))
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
    if (!address || typeof address === 'string') throw new Error('Endereço da API inválido.')
    let closing: Promise<void> | undefined
    return {
      baseUrl: `http://${config.host}:${address.port}`,
      close: () => {
        closing ??= closeServer(server).finally(disconnectDatabase)
        return closing
      }
    }
  } catch (error) {
    await disconnectDatabase()
    throw error
  }
}
