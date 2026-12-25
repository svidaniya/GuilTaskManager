import { data } from '../../api/data'
import { tr } from '../../../../shared/i18n'

export async function backupBeforePull(): Promise<void> {
  try {
    await data.backup.run()
  } catch (cause) {
    const detail = cause instanceof Error ? cause.message : tr('pullBackup.naoFoiPossivelGravarO')
    throw new Error(tr('pullBackup.oPullNaoFoiFeito', { detail }), { cause })
  }
}
