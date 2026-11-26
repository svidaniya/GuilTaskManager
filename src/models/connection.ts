import { atomic } from './database'
import { initializeDefaults } from './taskStatus.model'
import { getPrismaClient } from '../prisma/client'

export async function connectDatabase(databaseUrl: string): Promise<void> {
  await getPrismaClient(databaseUrl).$connect()
}

export async function checkDatabaseConnection(): Promise<void> {
  await getPrismaClient().$connect()
}

export async function disconnectDatabase(): Promise<void> {
  await getPrismaClient().$disconnect()
}

export async function initializeDatabase(): Promise<void> {
  await atomic(initializeDefaults)
}
