import { data } from '../../api/data'

export async function backupBeforePull(): Promise<void> {
  try {
    await data.backup.run()
  } catch (cause) {
    const detail = cause instanceof Error ? cause.message : 'Não foi possível gravar o backup.'
    throw new Error(`${detail} O pull não foi feito.`, { cause })
  }
}
