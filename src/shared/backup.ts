import type { SyncDiffGroup, SyncPullDiffTotals } from './sync'

export interface BackupStatus {
  /** Pasta efetiva: a escolhida ou a padrão. */
  directory: string
  lastBackupAt: string | null
  lastError: string | null
}

export interface BackupResult {
  path: string
}

export interface BackupEntry {
  /** Nome do arquivo dentro da pasta de backups. */
  id: string
  createdAt: string
}

/** O que muda nos dados atuais ao voltar para o backup. */
export interface BackupDiff {
  hasChanges: boolean
  groups: SyncDiffGroup[]
  totals: SyncPullDiffTotals
}
