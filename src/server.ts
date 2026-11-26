import express, { type ErrorRequestHandler } from 'express'
import { createServer, type Server } from 'node:http'
import { mkdir } from 'node:fs/promises'
import { dirname } from 'node:path'
import type { ApiConfig } from './config/api'
import { connectDatabase, disconnectDatabase } from './models/connection'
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
      const error = Object.assign(new Error('Origem não permitida.'), { status: 403 })
      next(error)
      return
    }
    if (origin) {
      response.setHeader('Access-Control-Allow-Origin', origin)
      response.vary('Origin')
      response.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS')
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
  api.use((_request, response) => {
    response.status(404).json({ error: 'Rota não encontrada.' })
  })
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- Express recognizes error middleware by its four parameters.
  const handleError: ErrorRequestHandler = (error, _request, response, _next) => {
    const status =
      typeof error.status === 'number' && error.status >= 400 && error.status < 500
        ? error.status
        : 500
    if (status === 500) console.error('Erro na API local:', error)
    response.status(status).json({
      error:
        status === 403
          ? 'Origem não permitida.'
          : status === 400
            ? 'JSON inválido.'
            : status === 413
              ? 'Corpo da requisição muito grande.'
              : 'Não foi possível atender à solicitação.'
    })
  }
  api.use(handleError)

  await mkdir(dirname(config.databasePath), { recursive: true })
  try {
    await connectDatabase(config.databaseUrl)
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
