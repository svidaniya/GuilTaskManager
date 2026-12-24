import { useCallback, useEffect, useState } from 'react'
import { ArrowLeft, GitCompare, History, RotateCcw, Trash2 } from 'lucide-react'
import { Button, Checkbox } from '../../components/ui'
import { ConfirmationDialog } from '../../components/ConfirmationDialog'
import { Modal } from '../../components/Modal'
import { data } from '../../api/data'
import type { BackupDiff, BackupEntry } from '../../../../shared/backup'
import { reloadWithNotice } from '../../components/pendingNotice'
import { ProfileDiffView } from './ProfileDiffView'

const REFRESH_MS = 5000

function formatDate(entry: BackupEntry): string {
  return new Date(entry.createdAt).toLocaleString('pt-BR')
}

function errorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : 'erro desconhecido.'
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
      setError(`Não foi possível comparar o backup: ${errorMessage(cause)}`)
    } finally {
      setBusy(false)
    }
  }

  async function restore(entry: BackupEntry): Promise<void> {
    setBusy(true)
    setError('')
    try {
      await data.backup.restore(entry.id)
      reloadWithNotice(`Dados restaurados do backup de ${formatDate(entry)}.`)
    } catch (cause) {
      setError(`Não foi possível restaurar o backup: ${errorMessage(cause)}`)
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
      setError(`Não foi possível apagar: ${errorMessage(cause)}`)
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
              Restaurar último backup
            </Button>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setOpen(true)}>
              <History size={14} />
              Histórico de backups
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={busy}
              onClick={() => setDeleting('all')}
            >
              <Trash2 size={14} />
              Apagar todos os backups
            </Button>
          </div>
          <p className="setting-description">Último backup na pasta: {formatDate(latest)}</p>
        </div>
      )}
      {error && !open && (
        <p className="setting-feedback error" role="alert">
          {error}
        </p>
      )}
      {open && (
        <Modal
          title={compared ? `Diferenças: ${formatDate(compared.entry)}` : 'Histórico de backups'}
          className="sync-pull-preview-modal"
          busy={busy}
          onClose={close}
        >
          {compared ? (
            <>
              <p className="setting-description">
                {compared.diff.hasChanges
                  ? 'Estas são as mudanças que voltar a este backup fará nos dados atuais.'
                  : 'Este backup é igual aos dados atuais.'}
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
                  Voltar ao histórico
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  disabled={busy}
                  onClick={() => setConfirming(compared.entry)}
                >
                  <RotateCcw size={14} />
                  Voltar a este estado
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
                  Selecionar todos
                </Checkbox>
                <Button
                  type="button"
                  variant="destructive"
                  disabled={busy || !selected.length}
                  onClick={() => setDeleting(selected)}
                >
                  <Trash2 size={14} />
                  Apagar selecionados{selected.length ? ` (${selected.length})` : ''}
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
                        Ver diferenças
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        disabled={busy}
                        onClick={() => setConfirming(entry)}
                      >
                        <RotateCcw size={14} />
                        Voltar a este estado
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        iconOnly
                        disabled={busy}
                        aria-label={`Apagar backup de ${formatDate(entry)}`}
                        title="Apagar backup"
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
              ? 'Apagar todos os backups?'
              : deleting.length === 1
                ? 'Apagar este backup?'
                : `Apagar ${deleting.length} backups?`
          }
          message={
            deleting === 'all'
              ? 'Todos os backups deste perfil na pasta atual serão apagados, incluindo os feitos antes do pull. Outros arquivos não serão tocados. Esta ação não pode ser desfeita.'
              : deleting.length === 1
                ? `O arquivo de backup de ${formatDate(deleting[0])} será apagado da pasta. Esta ação não pode ser desfeita.`
                : `${deleting.length} arquivos de backup serão apagados da pasta. Esta ação não pode ser desfeita.`
          }
          confirmLabel={deleting === 'all' ? 'Apagar todos' : 'Apagar'}
          busy={busy}
          busyLabel="Apagando…"
          onCancel={() => {
            if (!busy) setDeleting(null)
          }}
          onConfirm={() => void remove(deleting)}
        />
      )}
      {confirming && (
        <ConfirmationDialog
          title="Voltar a este backup?"
          message={`Os dados atuais deste perfil serão substituídos pelos do backup de ${formatDate(confirming)}. Músicas, imagens de fundo e avatar serão mantidos. Esta ação não pode ser desfeita.`}
          confirmLabel="Restaurar"
          busy={busy}
          busyLabel="Restaurando…"
          onCancel={() => {
            if (!busy) setConfirming(null)
          }}
          onConfirm={() => void restore(confirming)}
        />
      )}
    </>
  )
}
