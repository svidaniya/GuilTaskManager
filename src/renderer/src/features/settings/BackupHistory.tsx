import { useCallback, useEffect, useState } from 'react'
import { ArrowLeft, GitCompare, History, RotateCcw, Trash2 } from 'lucide-react'
import { Button, Checkbox } from '../../components/ui'
import { ConfirmationDialog } from '../../components/ConfirmationDialog'
import { Modal } from '../../components/Modal'
import { data } from '../../api/data'
import type { BackupDiff, BackupEntry } from '../../../../shared/backup'
import { reloadWithNotice } from '../../components/pendingNotice'
import { ProfileDiffView } from './ProfileDiffView'
import { language, tr } from '../../../../shared/i18n'

const REFRESH_MS = 5000

function formatDate(entry: BackupEntry): string {
  return new Date(entry.createdAt).toLocaleString(language())
}

function errorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : tr('backupController.erroDesconhecido')
}

export function BackupHistory(): React.JSX.Element | null {
  const [entries, setEntries] = useState<BackupEntry[]>([])
  const [open, setOpen] = useState(false)
  const [compared, setCompared] = useState<{ entry: BackupEntry; diff: BackupDiff } | null>(null)
  const [confirming, setConfirming] = useState<BackupEntry | null>(null)
  const [busy, setBusy] = useState(false)
  const [deleting, setDeleting] = useState<BackupEntry[] | 'all' | null>(null)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [error, setError] = useState('')

  const refresh = useCallback((): void => {
    void data.backup
      .history()
      .then(setEntries)
      .catch(() => setEntries([]))
  }, [])

  useEffect(() => {
    refresh()
    const timer = window.setInterval(refresh, REFRESH_MS)
    return () => window.clearInterval(timer)
  }, [refresh])

  function close(): void {
    setOpen(false)
    setCompared(null)
    setSelectedIds([])
    setError('')
  }

  async function compare(entry: BackupEntry): Promise<void> {
    setBusy(true)
    setError('')
    try {
      setCompared({ entry, diff: await data.backup.diff(entry.id) })
    } catch (cause) {
      setError(tr('backupHistory.naoFoiPossivelCompararO', { v: errorMessage(cause) }))
    } finally {
      setBusy(false)
    }
  }

  async function restore(entry: BackupEntry): Promise<void> {
    setBusy(true)
    setError('')
    try {
      await data.backup.restore(entry.id)
      reloadWithNotice(tr('backupHistory.dadosRestauradosDoBackupDe', { v: formatDate(entry) }))
    } catch (cause) {
      setError(tr('backupHistory.naoFoiPossivelRestaurarO', { v: errorMessage(cause) }))
    } finally {
      setConfirming(null)
      setBusy(false)
      refresh()
    }
  }

  function select(id: string, checked: boolean): void {
    setSelectedIds((current) =>
      checked ? [...current, id] : current.filter((item) => item !== id)
    )
  }

  async function remove(target: BackupEntry[] | 'all'): Promise<void> {
    setBusy(true)
    setError('')
    try {
      if (target === 'all') await data.backup.deleteAll()
      else {
        // One failure does not keep the other selected files.
        const results = await Promise.allSettled(
          target.map((entry) => data.backup.delete(entry.id))
        )
        const failed = results.find((result) => result.status === 'rejected')
        if (failed) throw failed.reason
      }
    } catch (cause) {
      setError(tr('backupHistory.naoFoiPossivelApagar', { v: errorMessage(cause) }))
    }
    setSelectedIds([])
    try {
      const next = await data.backup.history()
      setEntries(next)
      if (!next.length) close()
    } catch {
      setEntries([])
    } finally {
      setDeleting(null)
      setBusy(false)
    }
  }

  const latest = entries[0]
  // Files can leave the folder while the history is open, so only listed ones count.
  const selected = entries.filter((entry) => selectedIds.includes(entry.id))
  if (!latest && !open) return null

  return (
    <>
      {latest && (
        <div className="backup-restore">
          <div className="preference-actions">
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => setConfirming(latest)}
            >
              <RotateCcw size={14} />
              {tr('backupHistory.restaurarUltimoBackup')}
            </Button>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setOpen(true)}>
              <History size={14} />
              {tr('backupHistory.historicoDeBackups')}
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={busy}
              onClick={() => setDeleting('all')}
            >
              <Trash2 size={14} />
              {tr('backupHistory.apagarTodosOsBackups')}
            </Button>
          </div>
          <p className="setting-description">
            {tr('backupHistory.ultimoBackupNaPasta', { v: formatDate(latest) })}
          </p>
        </div>
      )}
      {error && !open && (
        <p className="setting-feedback error" role="alert">
          {error}
        </p>
      )}
      {open && (
        <Modal
          title={
            compared
              ? tr('backupHistory.diferencas', { v: formatDate(compared.entry) })
              : tr('backupHistory.historicoDeBackups')
          }
          className="sync-pull-preview-modal"
          busy={busy}
          onClose={close}
        >
          {compared ? (
            <>
              <p className="setting-description">
                {compared.diff.hasChanges
                  ? tr('backupHistory.estasSaoAsMudancasQue')
                  : tr('backupHistory.esteBackupEIgualAos')}
              </p>
              {compared.diff.hasChanges && <ProfileDiffView preview={compared.diff} />}
              <div className="confirmation-dialog-actions">
                <Button
                  data-sound="back"
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => setCompared(null)}
                >
                  <ArrowLeft size={14} />
                  {tr('backupHistory.voltarAoHistorico')}
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  disabled={busy}
                  onClick={() => setConfirming(compared.entry)}
                >
                  <RotateCcw size={14} />
                  {tr('backupHistory.voltarAEsteEstado')}
                </Button>
              </div>
            </>
          ) : (
            <>
              <div className="backup-history-toolbar">
                <Checkbox
                  checked={entries.length > 0 && selected.length === entries.length}
                  disabled={busy}
                  onChange={(checked) =>
                    setSelectedIds(checked ? entries.map((entry) => entry.id) : [])
                  }
                >
                  {tr('backupHistory.selecionarTodos')}
                </Checkbox>
                <Button
                  type="button"
                  variant="destructive"
                  disabled={busy || !selected.length}
                  onClick={() => setDeleting(selected)}
                >
                  <Trash2 size={14} />
                  {tr('backupHistory.apagarSelecionados')}
                  {selected.length ? ` (${selected.length})` : ''}
                </Button>
              </div>
              <ul className="backup-history-list">
                {entries.map((entry) => (
                  <li key={entry.id}>
                    <Checkbox
                      checked={selectedIds.includes(entry.id)}
                      disabled={busy}
                      onChange={(checked) => select(entry.id, checked)}
                    >
                      <span className="preference-label">{formatDate(entry)}</span>
                    </Checkbox>
                    <div className="profile-actions">
                      <Button
                        type="button"
                        variant="outline"
                        disabled={busy}
                        onClick={() => void compare(entry)}
                      >
                        <GitCompare size={14} />
                        {tr('backupHistory.verDiferencas')}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        disabled={busy}
                        onClick={() => setConfirming(entry)}
                      >
                        <RotateCcw size={14} />
                        {tr('backupHistory.voltarAEsteEstado')}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        iconOnly
                        disabled={busy}
                        aria-label={tr('backupHistory.apagarBackupDe', { v: formatDate(entry) })}
                        title={tr('backupHistory.apagarBackup')}
                        onClick={() => setDeleting([entry])}
                      >
                        <Trash2 size={14} />
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
          {error && (
            <p className="setting-feedback error" role="alert">
              {error}
            </p>
          )}
        </Modal>
      )}
      {deleting && (
        <ConfirmationDialog
          title={
            deleting === 'all'
              ? tr('backupHistory.apagarTodosOsBackups2')
              : deleting.length === 1
                ? tr('backupHistory.apagarEsteBackup')
                : tr('backupHistory.apagarBackups', { count: deleting.length })
          }
          message={
            deleting === 'all'
              ? tr('backupHistory.todosOsBackupsDestePerfil')
              : deleting.length === 1
                ? tr('backupHistory.oArquivoDeBackupDe', { v: formatDate(deleting[0]) })
                : tr('backupHistory.arquivosDeBackupSeraoApagados', { count: deleting.length })
          }
          confirmLabel={
            deleting === 'all' ? tr('backupHistory.apagarTodos') : tr('taskBoard.apagar')
          }
          busy={busy}
          busyLabel={tr('backupHistory.apagando')}
          onCancel={() => {
            if (!busy) setDeleting(null)
          }}
          onConfirm={() => void remove(deleting)}
        />
      )}
      {confirming && (
        <ConfirmationDialog
          title={tr('backupHistory.voltarAEsteBackup')}
          message={tr('backupHistory.osDadosAtuaisDestePerfil', { v: formatDate(confirming) })}
          confirmLabel={tr('titleBar.restaurar')}
          busy={busy}
          busyLabel={tr('backupHistory.restaurando')}
          onCancel={() => {
            if (!busy) setConfirming(null)
          }}
          onConfirm={() => void restore(confirming)}
        />
      )}
    </>
  )
}
