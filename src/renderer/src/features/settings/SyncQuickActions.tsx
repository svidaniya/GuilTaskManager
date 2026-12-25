import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, Check, CloudDownload, CloudUpload, LoaderCircle, X } from 'lucide-react'
import {
  formatSyncSize,
  isSyncOutOfDate,
  type SyncPullPreview,
  type SyncStatus
} from '../../../../shared/sync'
import { data } from '../../api/data'
import { AppToast } from '../../components/AppToast'
import { ConfirmationDialog } from '../../components/ConfirmationDialog'
import { Button } from '../../components/ui'
import { notifyProfileDataChanged } from '../workspaces/profileDataEvent'
import { usePreferences } from './preferencesContext'
import { backupBeforePull } from './pullBackup'
import { PullBackupChoice } from './PullBackupChoice'
import { tr } from '../../../../shared/i18n'

type Operation = 'commit' | 'preview-pull' | 'pull' | null

interface QuickToast {
  id: number
  kind: 'success' | 'info' | 'error'
  message: string
}

function errorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : tr('syncQuickActions.naoFoiPossivelConcluirA')
}

function pullConfirmMessage(preview: SyncPullPreview): string {
  const { added, removed, updated } = preview.totals
  return tr('syncQuickActions.oPullVaiSubstituirOs', {
    added,
    v: added === 1 ? tr('syncQuickActions.itemEntra') : tr('syncQuickActions.itensEntram'),
    removed,
    v2: removed === 1 ? tr('syncQuickActions.sai') : tr('syncQuickActions.saem'),
    updated,
    v3: updated === 1 ? tr('syncQuickActions.atualiza') : tr('syncQuickActions.atualizam')
  })
}

export function SyncQuickActions({ profileId }: { profileId: string }): React.JSX.Element | null {
  const { preferences } = usePreferences()
  const { syncEnabled, syncApiUrl, syncAutoCommit } = preferences
  const [snapshot, setSnapshot] = useState<{
    profileId: string
    apiUrl: string
    status: SyncStatus | null
  } | null>(null)
  const [operation, setOperation] = useState<Operation>(null)
  const [confirmCommit, setConfirmCommit] = useState(false)
  const [pullPreview, setPullPreview] = useState<SyncPullPreview | null>(null)
  const [backupFirst, setBackupFirst] = useState(true)
  const [toast, setToast] = useState<QuickToast | null>(null)
  const toastIdRef = useRef(0)
  // A pergunta aparece uma vez por versão do servidor; "Agora não" não a repete.
  const [fromServer, setFromServer] = useState(false)
  const askedRef = useRef('')

  useEffect(() => {
    if (!syncEnabled) return
    let cancelled = false
    const apply = (status: SyncStatus): void => {
      if (!cancelled) setSnapshot({ profileId, apiUrl: syncApiUrl, status })
    }
    const unsubscribe = data.sync.onStatusChange((updatedProfileId, next) => {
      if (!cancelled && updatedProfileId === profileId && next.apiUrl === syncApiUrl) apply(next)
    })
    void data.sync
      .status()
      .then(apply)
      .catch(() => {
        if (!cancelled) setSnapshot({ profileId, apiUrl: syncApiUrl, status: null })
      })
    return () => {
      cancelled = true
      unsubscribe()
    }
  }, [profileId, syncApiUrl, syncEnabled])

  function showToast(kind: QuickToast['kind'], message: string): void {
    toastIdRef.current += 1
    setToast({ id: toastIdRef.current, kind, message })
  }

  function refreshStatus(): void {
    void data.sync.status().catch(() => undefined)
  }

  async function commit(): Promise<void> {
    if (operation) return
    setOperation('commit')
    try {
      const result = await data.sync.commit()
      setConfirmCommit(false)
      if (result.unchanged) {
        showToast('info', tr('syncQuickActions.osDadosJaEstaoIguais'))
      } else {
        const size = result.sentBytes ? ` (${formatSyncSize(result.sentBytes)})` : ''
        showToast('success', tr('syncQuickActions.dadosEnviadosParaOServidor', { size }))
      }
      refreshStatus()
    } catch (cause) {
      setConfirmCommit(false)
      showToast('error', errorMessage(cause))
      refreshStatus()
    } finally {
      setOperation(null)
    }
  }

  async function previewPull(automatic = false): Promise<void> {
    if (operation) return
    setFromServer(automatic)
    setOperation('preview-pull')
    try {
      const preview = await data.sync.previewPull()
      if (!preview.hasRemoteData) {
        if (!automatic) showToast('info', tr('syncQuickActions.aindaNaoHaDadosNo'))
        return
      }
      if (!preview.hasChanges) {
        if (automatic) refreshStatus()
        else showToast('info', tr('syncQuickActions.osDadosLocaisJaEstao'))
        return
      }
      setBackupFirst(true)
      setPullPreview(preview)
    } catch (cause) {
      if (!automatic) showToast('error', errorMessage(cause))
    } finally {
      setOperation(null)
    }
  }

  async function applyPull(): Promise<void> {
    if (operation || !pullPreview) return
    setOperation('pull')
    try {
      if (backupFirst) await backupBeforePull()
      const result = await data.sync.pull()
      setPullPreview(null)
      if (result.applied) {
        notifyProfileDataChanged()
        showToast('success', tr('syncQuickActions.dadosDoServidorAplicadosA'))
      } else {
        showToast('info', tr('syncQuickActions.aindaNaoHaDadosNo'))
      }
      refreshStatus()
    } catch (cause) {
      setPullPreview(null)
      showToast('error', errorMessage(cause))
      refreshStatus()
    } finally {
      setOperation(null)
    }
  }

  const status =
    snapshot?.profileId === profileId && snapshot.apiUrl === syncApiUrl ? snapshot.status : null
  const hasToken = syncEnabled && status?.hasToken === true && !status.tokenStorageError
  const newerVersion =
    syncAutoCommit && hasToken && status && isSyncOutOfDate(status)
      ? `${profileId} ${status.serverLastCommitAt}`
      : null

  useEffect(() => {
    if (!newerVersion || askedRef.current === newerVersion) return
    if (operation || pullPreview || confirmCommit) return
    askedRef.current = newerVersion
    void previewPull(true)
    // `previewPull` muda a cada renderização; o que dispara é a versão e a tela estar livre.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newerVersion, operation, pullPreview, confirmCommit])

  if (!hasToken) return null

  const busy = operation !== null
  const commitBusy = operation === 'commit'
  const pullBusy = operation === 'preview-pull' || operation === 'pull'
  const pullLabel = pullBusy
    ? operation === 'preview-pull'
      ? tr('syncQuickActions.analisandoServidor')
      : tr('syncQuickActions.baixandoDados')
    : tr('syncQuickActions.receberDadosPull')

  return (
    <>
      <div
        className="sync-quick-actions"
        role="group"
        aria-label={tr('syncQuickActions.atalhosDeSincronizacao')}
      >
        <button
          type="button"
          className={`sync-shortcut${commitBusy ? ' is-busy' : ''}`}
          aria-label={
            commitBusy
              ? tr('syncActivityIndicator.enviandoDados')
              : tr('syncQuickActions.enviarDadosCommit')
          }
          title={
            commitBusy
              ? tr('syncActivityIndicator.enviandoDados')
              : tr('syncQuickActions.enviarDadosCommit')
          }
          disabled={busy}
          onClick={() => setConfirmCommit(true)}
        >
          {commitBusy ? (
            <LoaderCircle size={15} aria-hidden="true" />
          ) : (
            <CloudUpload size={15} aria-hidden="true" />
          )}
        </button>
        <button
          type="button"
          className={`sync-shortcut${pullBusy ? ' is-busy' : ''}`}
          aria-label={pullLabel}
          title={pullLabel}
          disabled={busy}
          onClick={() => void previewPull()}
        >
          {pullBusy ? (
            <LoaderCircle size={15} aria-hidden="true" />
          ) : (
            <CloudDownload size={15} aria-hidden="true" />
          )}
        </button>
      </div>

      {confirmCommit && (
        <ConfirmationDialog
          title={tr('syncQuickActions.enviarDadosCommit2')}
          message={tr('syncQuickActions.oUltimoDadoSalvoNo')}
          confirmLabel={tr('syncQuickActions.enviarDados')}
          busy={operation === 'commit'}
          busyLabel={tr('syncActivityIndicator.enviandoDados')}
          onCancel={() => {
            if (!operation) setConfirmCommit(false)
          }}
          onConfirm={() => void commit()}
        />
      )}
      {pullPreview && (
        <ConfirmationDialog
          title={
            fromServer
              ? tr('syncQuickActions.haNovidadesDeOutroDispositivo')
              : tr('syncQuickActions.baixarESubstituirDadosPull')
          }
          message={
            fromServer
              ? tr('syncQuickActions.seusDadosForamAtualizadosEm')
              : pullConfirmMessage(pullPreview)
          }
          confirmLabel={
            fromServer
              ? tr('syncQuickActions.atualizarAgora')
              : tr('syncQuickActions.baixarESubstituir')
          }
          cancelLabel={fromServer ? tr('syncQuickActions.agoraNao') : undefined}
          busy={operation === 'pull'}
          busyLabel={tr('syncQuickActions.baixandoDados')}
          onCancel={() => {
            if (!operation) setPullPreview(null)
          }}
          onConfirm={() => void applyPull()}
        >
          <PullBackupChoice
            checked={backupFirst}
            disabled={operation === 'pull'}
            onChange={setBackupFirst}
          />
        </ConfirmationDialog>
      )}

      {toast && toast.kind !== 'error' && (
        <AppToast key={toast.id} className="sync-copy-toast" onClose={() => setToast(null)}>
          <Check size={17} aria-hidden="true" />
          <span>{toast.message}</span>
          <Button
            type="button"
            variant="ghost"
            iconOnly
            aria-label={tr('reloadNotice.fecharAviso')}
            onClick={() => setToast(null)}
          >
            <X size={15} />
          </Button>
        </AppToast>
      )}
      {toast?.kind === 'error' && (
        <AppToast
          key={toast.id}
          className="pomodoro-toast workspace-error-toast"
          role="alert"
          autoCloseSeconds={8}
          onClose={() => setToast(null)}
        >
          <span className="pomodoro-toast-icon" aria-hidden="true">
            <AlertTriangle size={17} />
          </span>
          <div className="pomodoro-toast-copy">
            <strong>{tr('syncQuickActions.naoFoiPossivelSincronizar')}</strong>
            <p>{toast.message}</p>
          </div>
          <Button
            data-sound="back"
            variant="ghost"
            className="pomodoro-toast-close"
            type="button"
            iconOnly
            aria-label={tr('reloadNotice.fecharAviso')}
            onClick={() => setToast(null)}
          >
            <X size={15} />
          </Button>
        </AppToast>
      )}
    </>
  )
}
