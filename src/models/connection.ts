import { atomic } from './database'
import { initializeDefaults } from './taskStatus.model'
import { initializeDefaults as initializeWorkspaceDefaults } from './workspace.model'
import { getPrismaClient, releasePrismaClient } from '../prisma/client'

export async function connectDatabase(databaseUrl: string): Promise<void> {
  await getPrismaClient(databaseUrl).$connect()
}

export async function checkDatabaseConnection(): Promise<void> {
  await getPrismaClient().$connect()
}

export async function disconnectDatabase(): Promise<void> {
  await releasePrismaClient()
}

export async function initializeDatabase(): Promise<void> {
  await atomic(async () => {
    await initializeDefaults()
    await initializeWorkspaceDefaults()
  })
}
