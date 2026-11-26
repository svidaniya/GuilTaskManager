import { checkDatabaseConnection } from '../models/connection'

export async function getHealth(): Promise<{ status: 'ok' }> {
  await checkDatabaseConnection()
  return { status: 'ok' }
}
