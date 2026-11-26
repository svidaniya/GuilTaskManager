import { PrismaClient } from './generated/client'
import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3'

let client: PrismaClient | undefined
let configuredUrl: string | undefined

// Created once during API startup; every model reuses this same client.
export function getPrismaClient(databaseUrl?: string): PrismaClient {
  if (databaseUrl && configuredUrl && databaseUrl !== configuredUrl) {
    throw new Error('O Prisma Client já foi configurado para outro banco.')
  }
  if (!client) {
    if (!databaseUrl) throw new Error('Inicialize a conexão da API antes de acessar os models.')
    const adapter = new PrismaBetterSqlite3({ url: databaseUrl })
    client = new PrismaClient({ adapter })
    configuredUrl = databaseUrl
  }
  return client
}

export async function releasePrismaClient(): Promise<void> {
  await client?.$disconnect()
  client = undefined
  configuredUrl = undefined
}
