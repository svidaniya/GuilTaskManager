import { AsyncLocalStorage } from 'node:async_hooks'
import type { Prisma } from '../prisma/generated/client'
import { getPrismaClient } from '../prisma/client'

const transactions = new AsyncLocalStorage<Prisma.TransactionClient>()

export function database(): Prisma.TransactionClient {
  return transactions.getStore() ?? getPrismaClient()
}

// Services can coordinate several models atomically without receiving a Prisma client.
export async function atomic<T>(operation: () => Promise<T>): Promise<T> {
  if (transactions.getStore()) return operation()
  return getPrismaClient().$transaction((transaction) => transactions.run(transaction, operation))
}
