import { useCallback, useEffect, useId, useState } from 'react'
import {
  CloudDownload,
  CloudUpload,
  ChevronDown,
  Check,
  Copy,
  ClipboardPaste,
  Eye,
  EyeOff,
  Link2,
  LoaderCircle,
  Pencil,
  Power,
  RefreshCw,
  ShieldAlert,
  Trash2,
  Unplug,
  X
} from 'lucide-react'
import { Button, Checkbox, ContentSection, Input, StatusPill } from '../../components/ui'
import { ConfirmationDialog } from '../../components/ConfirmationDialog'
import { Modal } from '../../components/Modal'
import { AppToast } from '../../components/AppToast'
import { playUiSound } from '../../components/uiSounds'
import { data } from '../../api/data'
import { notifyProfileDataChanged } from '../workspaces/profileDataEvent'
import { HttpError } from '../../api/client'
import { usePreferences } from './preferencesContext'
import { backupBeforePull } from './pullBackup'
import { PullBackupChoice } from './PullBackupChoice'
import { ProfileDiffView } from './ProfileDiffView'
import {
  DEFAULT_SYNC_API_URL,
  isSyncOutOfDate,
  formatSyncSize,
  normalizeSyncApiUrl,
  normalizeSyncToken,
  type SyncApiProbe,
  type SyncPullPreview,
  type SyncPullResult,
  type SyncStatus
} from '../../../../shared/sync'
import { language, tr } from '../../../../shared/i18n'

type Feedback = { error: boolean; message: string; target?: 'token' } | null
type Operation =
  | 'save-route'
  | 'test-route'
  | 'paste-route'
  | 'create'
  | 'attach'
  | 'detach'
  | 'delete'
  | 'reveal'
  | 'copy'
  | 'commit'
  | 'preview-pull'
  | 'pull'
  | null
type ConfirmKind = 'detach' | 'delete' | 'commit' | null

const TOKEN_DESCRIPTION = tr('syncSettings.eAChaveQueDescriptografa')
const TOKEN_WARNING = tr('syncSettings.quemTiverOTokenPode')

const OPERATION_LABEL: Record<Exclude<Operation, null>, string> = {
  'save-route': tr('syncSettings.salvandoRota'),
  'test-route': tr('syncSettings.testandoApi'),
  'paste-route': tr('syncSettings.colandoRota'),
  create: tr('syncSettings.criandoToken'),
  attach: tr('syncSettings.acoplandoToken'),
  detach: tr('syncSettings.desacoplandoToken'),
  delete: tr('syncSettings.apagandoToken'),
  reveal: tr('syncSettings.lendoToken'),
  copy: tr('syncSettings.copiandoToken'),
  commit: tr('syncSettings.enviandoDados'),
  'preview-pull': tr('syncSettings.analisandoPull'),
  pull: tr('syncSettings.baixandoDados')
}

const COOLDOWN_ACTION: Record<Exclude<Operation, null>, string> = {
  'save-route': tr('syncSettings.alterarOServidor'),
  'test-route': tr('syncSettings.testarARota'),
  'paste-route': tr('syncSettings.colarARota'),
  create: tr('syncSettings.criarOToken'),
  attach: tr('syncSettings.acoplarOToken'),
  detach: tr('syncSettings.desacoplarOToken'),
  delete: tr('syncSettings.apagarOToken'),
  reveal: tr('syncSettings.mostrarOToken'),
  copy: tr('syncSettings.copiarOToken'),
  commit: tr('syncSettings.enviarOsDados'),
  'preview-pull': tr('syncSettings.analisarOPull'),
  pull: tr('syncSettings.baixarOsDados')
}

function formatTimestamp(value: string | null): string {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isFinite(date.getTime()) ? date.toLocaleString(language()) : value
}

export function SyncSettings(): React.JSX.Element {
  const { preferences, save, saving } = usePreferences()
  const syncEnabled = preferences.syncEnabled
  const [status, setStatus] = useState<SyncStatus | null>(null)
  const [statusLoading, setStatusLoading] = useState(true)
  const [serverOpen, setServerOpen] = useState(false)
  const [serverDraft, setServerDraft] = useState('')
  const [serverError, setServerError] = useState('')
  const [serverProbe, setServerProbe] = useState<SyncApiProbe | null>(null)
  const [serverAcknowledged, setServerAcknowledged] = useState(false)
  const [attachOpen, setAttachOpen] = useState(false)
  const [attachValue, setAttachValue] = useState('')
  const [attachError, setAttachError] = useState('')
  const [revealedToken, setRevealedToken] = useState<string | null>(null)
  const [tokenRevealedByUser, setTokenRevealedByUser] = useState(false)
  const [feedback, setFeedback] = useState<Feedback>(null)
  const [warning, setWarning] = useState<{
    title: string
    message: string
    error?: boolean
  } | null>(null)
  const warningMessageId = useId()
  const [copyNotice, setCopyNotice] = useState(0)
  const [operation, setOperation] = useState<Operation>(null)
  const [confirm, setConfirm] = useState<ConfirmKind>(null)
  const [pullPreview, setPullPreview] = useState<SyncPullPreview | null>(null)
  const [backupFirst, setBackupFirst] = useState(true)
  const [tokenExpanded, setTokenExpanded] = useState<boolean | null>(null)
  const tokenContentId = useId()
  const pullPreviewMessageId = useId()
  const busy = operation !== null

  const refreshStatus = useCallback(async (reportError = true): Promise<void> => {
    setStatusLoading(true)
    try {
      setStatus(await data.sync.status())
    } catch (cause) {
      setStatus(null)
      if (reportError)
        setFeedback({
          error: true,
          message:
            cause instanceof Error ? cause.message : tr('syncSettings.naoFoiPossivelConsultarA')
        })
    } finally {
      setStatusLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!syncEnabled) return
    let cancelled = false
    const unsubscribe = data.sync.onStatusChange((_profileId, next) => {
      if (!cancelled) {
        setStatus(next)
        setStatusLoading(false)
      }
    })
    void data.sync
      .status()
      .then((next) => {
        if (!cancelled) setStatus(next)
      })
      .catch((cause) => {
        if (cancelled) return
        setStatus(null)
        setFeedback({
          error: true,
          message:
            cause instanceof Error ? cause.message : tr('syncSettings.naoFoiPossivelConsultarA')
        })
      })
      .finally(() => {
        if (!cancelled) setStatusLoading(false)
      })
    return () => {
      cancelled = true
      unsubscribe()
    }
  }, [syncEnabled])

  async function toggleSync(): Promise<void> {
    if (busy || saving) return
    const saved = await save({ ...preferences, syncEnabled: !syncEnabled })
    if (saved) {
      setStatus(null)
      setStatusLoading(!syncEnabled)
      setFeedback(null)
      setRevealedToken(null)
      setServerOpen(false)
      setAttachOpen(false)
      setTokenExpanded(null)
      setConfirm(null)
      setPullPreview(null)
    }
  }

  async function toggleAutoCommit(): Promise<void> {
    if (busy || saving) return
    await save({ ...preferences, syncAutoCommit: !preferences.syncAutoCommit })
  }

  async function run(
    op: Exclude<Operation, null>,
    task: () => Promise<void>,
    onError?: (message: string) => void
  ): Promise<boolean> {
    setOperation(op)
    setFeedback(null)
    try {
      await task()
      return true
    } catch (cause) {
      const message =
        cause instanceof Error ? cause.message : tr('syncSettings.naoFoiPossivelConcluirA')
      if (
        cause instanceof HttpError &&
        (cause.status === 429 || cause.code === 'SYNC_RATE_LIMITED')
      ) {
        const wait =
          /Tente novamente em (.+?)\.?$/.exec(message)?.[1] ?? tr('syncSettings.algunsInstantes')
        setWarning({
          title: tr('syncSettings.aguardeAntesDeTentarNovamente'),
          message: tr('syncSettings.naoFoiPossivelNoMomento', { v: COOLDOWN_ACTION[op], wait })
        })
        return false
      }
      if (
        message === tr('syncService.oTokenEInvalido') ||
        (cause instanceof HttpError &&
          (cause.code === 'SYNC_UNAUTHORIZED' ||
            (op === 'attach' && cause.code === 'VALIDATION_ERROR')))
      ) {
        setWarning({ title: tr('syncSettings.tokenInvalido'), message, error: true })
        return false
      }
      setFeedback({ error: true, message, target: op === 'copy' ? 'token' : undefined })
      onError?.(message)
      return false
    } finally {
      setOperation(null)
    }
  }

  function openServer(): void {
    setServerAcknowledged(false)
    setServerDraft(status?.apiUrl ?? DEFAULT_SYNC_API_URL)
    setServerError('')
    setServerProbe(null)
    setFeedback(null)
    setServerOpen(true)
  }

  function openAttach(): void {
    setAttachValue('')
    setAttachError('')
    setFeedback(null)
    setAttachOpen(true)
  }

  async function pasteRoute(): Promise<void> {
    if (busy) return
    setServerError('')
    await run(
      'paste-route',
      async () => {
        const text = (await window.api.app.pasteText()).trim()
        if (!text) throw new Error(tr('syncSettings.aAreaDeTransferenciaNao'))
        setServerDraft(text)
        setServerProbe(null)
        setServerAcknowledged(false)
      },
      setServerError
    )
  }

  async function saveRoute(testOnly = false): Promise<void> {
    if (busy) return
    setServerError('')
    let normalized: string
    try {
      normalized = normalizeSyncApiUrl(serverDraft)
    } catch (cause) {
      setServerError(cause instanceof Error ? cause.message : tr('syncSettings.rotaInvalida'))
      return
    }
    if (normalized === status?.apiUrl) {
      setServerError(tr('syncSettings.informeUmaApiDiferenteDa'))
      return
    }
    if (testOnly || !serverProbe || serverProbe.apiUrl !== normalized) {
      setServerProbe(null)
      setServerAcknowledged(false)
      await run(
        'test-route',
        async () => {
          const [result] = await Promise.allSettled([
            data.sync.testApi(normalized),
            new Promise<void>((resolve) => window.setTimeout(resolve, 1000))
          ])
          if (result.status === 'rejected') throw result.reason
          setServerProbe(result.value)
        },
        () => setServerError(tr('syncSettings.servidorSyncNaoEncontrado'))
      )
      return
    }
    if (!serverProbe.online || (hasToken && !serverAcknowledged)) return
    const saved = await run(
      'save-route',
      async () => {
        // Detach before changing the URL so the old token cannot reach the new API.
        if (hasToken) await data.sync.detachToken()
        setRevealedToken(null)
        setStatus((current) => (current ? { ...current, hasToken: false } : current))
        const result = await save({ ...preferences, syncApiUrl: normalized })
        if (!result) {
          await refreshStatus(false)
          throw new Error(
            hasToken
              ? tr('syncSettings.naoFoiPossivelSalvarA')
              : tr('syncSettings.naoFoiPossivelSalvarA2')
          )
        }
        setServerDraft(normalized)
        setFeedback({
          error: false,
          message: tr('syncSettings.apiAlteradaEstePerfilEsta')
        })
        await refreshStatus(false)
      },
      setServerError
    )
    if (saved) setServerOpen(false)
  }

  async function createToken(): Promise<void> {
    await run('create', async () => {
      const result = await data.sync.createToken()
      setRevealedToken(result.token)
      setTokenRevealedByUser(false)
      setTokenExpanded(true)
      playUiSound('newTask')
      setWarning({
        title: tr('syncSettings.tokenGeradoComSucesso'),
        message: tr('syncSettings.copieOTokenEGuarde')
      })
      await refreshStatus(false)
    })
  }

  async function attachToken(): Promise<void> {
    setAttachError('')
    const attached = await run(
      'attach',
      async () => {
        const token = normalizeSyncToken(attachValue)
        await data.sync.attachToken(token)
        setFeedback({ error: false, message: tr('syncSettings.tokenAcoplado') })
        await refreshStatus(false)
      },
      setAttachError
    )
    if (attached) {
      setAttachOpen(false)
      setAttachValue('')
    }
  }

  async function detachToken(): Promise<void> {
    await run('detach', async () => {
      await data.sync.detachToken()
      setRevealedToken(null)
      setFeedback({ error: false, message: tr('syncSettings.tokenDesacopladoApenasDestePerfil') })
      await refreshStatus(false)
    })
  }

  async function deleteRemoteToken(): Promise<void> {
    await run('delete', async () => {
      await data.sync.deleteRemoteToken()
      setRevealedToken(null)
      setFeedback({ error: false, message: tr('syncSettings.tokenEDadosApagadosNo') })
      await refreshStatus(false)
    })
  }

  async function toggleReveal(): Promise<void> {
    if (revealedToken) {
      setRevealedToken(null)
      setTokenRevealedByUser(false)
      return
    }
    await run('reveal', async () => {
      const result = await data.sync.revealToken()
      setRevealedToken(result.token)
      setTokenRevealedByUser(true)
    })
  }

  async function copyToken(): Promise<void> {
    await run('copy', async () => {
      const token = revealedToken ?? (await data.sync.revealToken()).token
      try {
        await window.api.app.copyText(token)
      } catch {
        throw new Error(tr('syncSettings.naoFoiPossivelCopiarMostre'))
      }
      setCopyNotice((notice) => notice + 1)
    })
  }

  async function commit(): Promise<void> {
    await run('commit', async () => {
      const result = await data.sync.commit()
      setFeedback({
        error: false,
        message: result.unchanged
          ? tr('syncQuickActions.osDadosJaEstaoIguais')
          : tr('syncSettings.dadosEnviadosCommitLocalServidor', {
              v: result.sentBytes ? ` (${formatSyncSize(result.sentBytes)})` : '',
              v2: formatTimestamp(result.lastCommitAt),
              v3: formatTimestamp(result.serverUpdatedAt)
            })
      })
      await refreshStatus(false)
    })
  }

  async function previewPull(): Promise<void> {
    if (busy) return
    setPullPreview(null)
    await run('preview-pull', async () => {
      const preview: SyncPullPreview = await data.sync.previewPull()
      if (!preview.hasRemoteData) {
        setFeedback({
          error: false,
          message: tr('syncQuickActions.aindaNaoHaDadosNo')
        })
        return
      }
      setBackupFirst(true)
      setPullPreview(preview)
    })
  }

  async function pull(): Promise<void> {
    setPullPreview(null)
    await run('pull', async () => {
      if (backupFirst) await backupBeforePull()
      const result: SyncPullResult = await data.sync.pull()
      if (!result.applied) {
        setFeedback({
          error: false,
          message: tr('syncQuickActions.aindaNaoHaDadosNo')
        })
      } else {
        notifyProfileDataChanged()
        setFeedback({
          error: false,
          message: tr('syncQuickActions.dadosDoServidorAplicadosA')
        })
      }
      await refreshStatus(false)
    })
  }

  const hasToken = status?.hasToken === true
  const tokenIsExpanded = tokenExpanded ?? !hasToken
  const storageBlocked = status?.tokenStorageAvailable === false
  let statusTone: 'neutral' | 'success' | 'warning' | 'danger' = 'neutral'
  let statusLabel: string
  if (!status) {
    statusLabel = statusLoading ? tr('syncSettings.verificando') : tr('syncSettings.indisponivel')
  } else if (!hasToken) {
    statusLabel = 'Local (Isolado)'
  } else if (status.tokenStorageError) {
    statusTone = 'danger'
    statusLabel = tr('syncSettings.erroNoToken')
  } else if (!status.online) {
    statusTone = 'danger'
    statusLabel = 'Offline'
  } else if (isSyncOutOfDate(status)) {
    statusTone = 'warning'
    statusLabel = tr('syncConnectionIndicator.desincronizado')
  } else {
    statusTone = 'success'
    statusLabel = tr('syncConnectionIndicator.sincronizado')
  }

  return (
    <ContentSection title={tr('syncSettings.sincronizacao')} className="settings-content-section">
      {copyNotice > 0 && (
        <AppToast key={copyNotice} className="sync-copy-toast" onClose={() => setCopyNotice(0)}>
          <Check size={17} aria-hidden="true" />
          <span>{tr('syncSettings.tokenCopiado')}</span>
          <Button
            type="button"
            variant="ghost"
            iconOnly
            aria-label={tr('syncSettings.fecharNotificacao')}
            onClick={() => setCopyNotice(0)}
          >
            <X size={15} />
          </Button>
        </AppToast>
      )}
      <p className="setting-description">{tr('syncSettings.enviaERecebeOsDados')}</p>

      <section className="sync-server-section" aria-labelledby="sync-server-title">
        <div className="sync-server-row">
          <div className="sync-server-copy">
            <span className="preference-label" id="sync-server-title">
              {tr('syncSettings.servidorSync')}
            </span>
            {syncEnabled ? (
              <>
                <div className="sync-server-address">
                  <code className="sync-server-url">
                    {status?.apiUrl ?? preferences.syncApiUrl}
                  </code>
                  {status && (
                    <span
                      className={`sync-server-status${status.online ? ' is-online' : ''}`}
                      role="status"
                      aria-label={status.online ? 'API online' : 'API offline'}
                      title={status.online ? 'API online' : 'API offline'}
                    />
                  )}
                </div>
                {status && (
                  <p className="setting-description sync-help">
                    {status.help ?? tr('syncSettings.aApiNaoInformouUma')}
                  </p>
                )}
              </>
            ) : (
              <p className="setting-description">{tr('syncSettings.sincronizacaoDesligada')}</p>
            )}
          </div>
          <div className="sync-server-actions">
            {syncEnabled && status && (
              <>
                {!status.online && (
                  <Button
                    type="button"
                    variant="outline"
                    iconOnly
                    disabled={statusLoading || busy}
                    aria-label={tr('syncSettings.tentarConexao')}
                    title={tr('syncSettings.tentarConexao')}
                    onClick={() => void refreshStatus()}
                  >
                    <RefreshCw size={16} />
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  iconOnly
                  disabled={busy}
                  aria-label={tr('syncSettings.editarServidorSync')}
                  title={tr('syncSettings.editarServidorSync')}
                  onClick={openServer}
                >
                  <Pencil size={16} />
                </Button>
              </>
            )}
            <Button
              type="button"
              variant={syncEnabled ? 'primary' : 'outline'}
              iconOnly
              role="switch"
              aria-checked={syncEnabled}
              aria-label={tr('syncSettings.ativarSincronizacao')}
              title={
                syncEnabled
                  ? tr('syncSettings.desligarSincronizacao')
                  : tr('syncSettings.ligarSincronizacao')
              }
              disabled={busy || saving}
              onClick={() => void toggleSync()}
            >
              <Power size={16} />
            </Button>
          </div>
        </div>
      </section>

      {syncEnabled && status?.online && status.hasToken && (
        <section className="sync-server-section" aria-labelledby="sync-auto-title">
          <div className="sync-server-row">
            <div className="sync-server-copy">
              <h3 className="sync-subheading" id="sync-auto-title">
                {tr('syncSettings.sincronizacaoAutomatica')}
              </h3>
              <p className="setting-description">{tr('syncSettings.suasAlteracoesSaoSalvasNo')}</p>
            </div>
            <div className="sync-server-actions">
              <Button
                type="button"
                variant={preferences.syncAutoCommit ? 'primary' : 'outline'}
                iconOnly
                role="switch"
                aria-checked={preferences.syncAutoCommit}
                aria-label={tr('syncSettings.ativarSincronizacaoAutomatica')}
                title={
                  preferences.syncAutoCommit
                    ? tr('syncSettings.desligarSincronizacaoAutomatica')
                    : tr('syncSettings.ligarSincronizacaoAutomatica')
                }
                disabled={busy || saving}
                onClick={() => void toggleAutoCommit()}
              >
                <Power size={16} />
              </Button>
            </div>
          </div>
        </section>
      )}

      {syncEnabled && !status && statusLoading && (
        <p className="setting-feedback" role="status">
          {tr('syncSettings.consultandoAApiDeSincronizacao')}
        </p>
      )}
      {syncEnabled && !status && !statusLoading && (
        <div className="sync-retry">
          <p className="setting-feedback error" role="alert">
            {feedback?.error ? feedback.message : tr('syncSettings.naoFoiPossivelConsultarA2')}
          </p>
          <Button type="button" variant="outline" onClick={() => void refreshStatus()}>
            <RefreshCw size={16} />
            {tr('taskBoard.tentarNovamente')}
          </Button>
        </div>
      )}

      {syncEnabled && status?.online && (
        <section className="sync-state-block" aria-labelledby="sync-state-title">
          <div className="sync-state-header">
            <h3 className="sync-subheading" id="sync-state-title">
              {tr('syncSettings.estado')}
            </h3>
            <StatusPill tone={statusTone}>{statusLabel}</StatusPill>
          </div>

          {status && (
            <>
              <dl className="sync-meta-list">
                <div className="sync-meta-row">
                  <dt>{tr('syncSettings.ultimoDadoNoServidor')}</dt>
                  <dd>{formatTimestamp(status.serverLastCommitAt)}</dd>
                </div>
                <div className="sync-meta-row">
                  <dt>{tr('syncSettings.ultimoCommitDesteApp')}</dt>
                  <dd>{formatTimestamp(status.lastCommitAt)}</dd>
                </div>
                <div className="sync-meta-row">
                  <dt>{tr('syncSettings.ultimoPullDesteApp')}</dt>
                  <dd>{formatTimestamp(status.lastPullAt)}</dd>
                </div>
              </dl>
              <div className="sync-actions">
                {hasToken ? (
                  <>
                    <Button
                      type="button"
                      variant="primary"
                      disabled={busy}
                      onClick={() => setConfirm('commit')}
                    >
                      <CloudUpload size={16} />
                      Commit
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={busy}
                      onClick={() => void previewPull()}
                    >
                      <CloudDownload size={16} />
                      Pull
                    </Button>
                  </>
                ) : (
                  <span className="setting-description">
                    {tr('syncSettings.enviosERecebimentosFicamDisponiveis')}
                  </span>
                )}
                <Button
                  className="sync-refresh"
                  type="button"
                  variant="outline"
                  iconOnly
                  disabled={statusLoading || busy}
                  aria-label={tr('syncSettings.atualizarStatus')}
                  title={tr('syncSettings.atualizarStatus')}
                  onClick={() => void refreshStatus()}
                >
                  <RefreshCw size={16} />
                </Button>
              </div>
            </>
          )}

          {status?.tokenStorageError && (
            <p className="setting-feedback error" role="alert">
              {status.tokenStorageError}
            </p>
          )}
        </section>
      )}

      {syncEnabled && status?.online && (
        <>
          <section className="settings-subsection" aria-labelledby="sync-token-title">
            <button
              type="button"
              className="settings-subsection-toggle"
              aria-expanded={tokenIsExpanded}
              aria-controls={tokenContentId}
              onClick={() => setTokenExpanded(!tokenIsExpanded)}
            >
              <span className="preference-label" id="sync-token-title">
                {tr('syncSettings.tokenDeAcesso')}
              </span>
              <ChevronDown size={15} aria-hidden="true" />
            </button>
            <div className="sync-subsection-content" id={tokenContentId} hidden={!tokenIsExpanded}>
              <p className="setting-description">{TOKEN_DESCRIPTION}</p>
              {hasToken ? (
                <div className="sync-token-field">
                  <Input
                    aria-label={tr('syncSettings.tokenDeAcesso')}
                    readOnly
                    spellCheck={false}
                    value={revealedToken ?? '•'.repeat(28)}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    iconOnly
                    disabled={busy}
                    aria-label={
                      revealedToken
                        ? tr('syncSettings.ocultarToken')
                        : tr('syncSettings.mostrarToken')
                    }
                    title={
                      revealedToken
                        ? tr('syncSettings.ocultarToken')
                        : tr('syncSettings.mostrarToken')
                    }
                    onClick={() => void toggleReveal()}
                  >
                    {revealedToken ? <EyeOff size={16} /> : <Eye size={16} />}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    iconOnly
                    disabled={busy}
                    aria-label={tr('syncSettings.copiarToken')}
                    title={tr('syncSettings.copiarToken')}
                    onClick={() => void copyToken()}
                  >
                    <Copy size={16} />
                  </Button>
                </div>
              ) : (
                <div className="sync-token-actions">
                  <Button
                    type="button"
                    variant="primary"
                    disabled={busy || statusLoading || storageBlocked}
                    onClick={() => void createToken()}
                  >
                    <Link2 size={16} />
                    {tr('syncSettings.cadastrarToken')}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busy || statusLoading || storageBlocked}
                    onClick={openAttach}
                  >
                    {tr('syncSettings.acoplarToken')}
                  </Button>
                </div>
              )}
              {hasToken && feedback?.target === 'token' && (
                <p
                  className={`setting-feedback${feedback.error ? ' error' : ''}`}
                  role={feedback.error ? 'alert' : 'status'}
                >
                  {feedback.message}
                </p>
              )}
              {hasToken && revealedToken && tokenRevealedByUser && (
                <div className="sync-warning">
                  <ShieldAlert size={16} aria-hidden="true" />
                  <p>{TOKEN_WARNING}</p>
                </div>
              )}
              {hasToken && (
                <section className="sync-danger-zone" aria-labelledby="sync-danger-title">
                  <h4 className="sync-danger-title" id="sync-danger-title">
                    {tr('syncSettings.zonaDePerigo')}
                  </h4>
                  <div className="sync-danger-row">
                    <div>
                      <span className="preference-label">{tr('syncSettings.desacoplarToken')}</span>
                      <p className="setting-description">
                        {tr('syncSettings.removeOTokenDesteApp')}
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={busy}
                      onClick={() => setConfirm('detach')}
                    >
                      <Unplug size={16} />
                      {tr('syncSettings.desacoplar')}
                    </Button>
                  </div>
                  <div className="sync-danger-row">
                    <div>
                      <span className="preference-label">{tr('syncSettings.apagarToken')}</span>
                      <p className="setting-description">{tr('syncSettings.apagaOTokenEOs')}</p>
                    </div>
                    <Button
                      type="button"
                      variant="destructive"
                      disabled={busy}
                      onClick={() => setConfirm('delete')}
                    >
                      <Trash2 size={16} />
                      {tr('syncSettings.apagarToken')}
                    </Button>
                  </div>
                </section>
              )}
            </div>
          </section>
        </>
      )}

      {busy && operation && operation !== 'copy' && (
        <p className="setting-feedback" role="status">
          {OPERATION_LABEL[operation]}…
        </p>
      )}
      {feedback && feedback.target !== 'token' && (status !== null || !feedback.error) && (
        <p
          className={`setting-feedback${feedback.error ? ' error' : ''}`}
          role={feedback.error ? 'alert' : 'status'}
        >
          {feedback.message}
        </p>
      )}
      {pullPreview && (
        <Modal
          title={tr('syncSettings.previaDoPull')}
          className="sync-pull-preview-modal"
          descriptionId={pullPreviewMessageId}
          onClose={() => setPullPreview(null)}
        >
          <div className="confirmation-dialog-body">
            <span className="confirmation-dialog-icon" aria-hidden="true">
              <CloudDownload size={17} />
            </span>
            <p className="confirmation-dialog-message" id={pullPreviewMessageId}>
              {pullPreview.hasChanges
                ? tr('syncSettings.estasSaoAsMudancasQue')
                : tr('syncSettings.osDadosLocaisJaEstao')}
            </p>
          </div>
          {pullPreview.hasChanges && <ProfileDiffView preview={pullPreview} />}
          {pullPreview.hasChanges && (
            <PullBackupChoice checked={backupFirst} onChange={setBackupFirst} />
          )}
          <div className="confirmation-dialog-actions">
            {pullPreview.hasChanges ? (
              <>
                <Button
                  data-sound="back"
                  type="button"
                  variant="outline"
                  onClick={() => setPullPreview(null)}
                >
                  {tr('texts.cancelar')}
                </Button>
                <Button type="button" variant="primary" onClick={() => void pull()}>
                  <CloudDownload size={16} />
                  {tr('syncQuickActions.baixarESubstituir')}
                </Button>
              </>
            ) : (
              <Button
                data-sound="back"
                type="button"
                variant="primary"
                onClick={() => setPullPreview(null)}
              >
                {tr('modal.fechar')}
              </Button>
            )}
          </div>
        </Modal>
      )}

      {serverOpen && status && (
        <Modal
          title={tr('syncSettings.servidorDeSincronizacao')}
          className="sync-server-modal"
          busy={busy}
          onClose={() => setServerOpen(false)}
        >
          <form
            className="profile-form sync-server-form"
            onSubmit={(event) => {
              event.preventDefault()
              void saveRoute()
            }}
          >
            <div className="profile-form-field">
              <label htmlFor="sync-api-url">{tr('syncSettings.rotaDaApi')}</label>
              <div className="sync-route-controls">
                <div className="sync-token-field">
                  <Input
                    id="sync-api-url"
                    type="url"
                    value={serverDraft}
                    spellCheck={false}
                    autoFocus
                    disabled={busy}
                    onChange={(event) => {
                      setServerDraft(event.target.value)
                      setServerError('')
                      setServerProbe(null)
                      setServerAcknowledged(false)
                    }}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    iconOnly
                    disabled={busy}
                    aria-label={tr('syncSettings.colarRotaDaApi')}
                    title={tr('syncSettings.colarRotaDaApi')}
                    onClick={() => void pasteRoute()}
                  >
                    <ClipboardPaste size={16} />
                  </Button>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy || !serverDraft.trim() || serverDraft.trim() === status.apiUrl}
                  onClick={() => void saveRoute(true)}
                >
                  {tr('syncSettings.testar')}
                </Button>
              </div>
              <div className="sync-route-feedback" aria-busy={operation === 'test-route'}>
                {operation === 'test-route' ? (
                  <p className="sync-api-loading" role="status">
                    <LoaderCircle size={16} aria-hidden="true" />
                    {tr('syncSettings.testandoRota')}
                  </p>
                ) : serverError ? (
                  <p className="sync-api-result is-error" role="alert">
                    {serverError}
                  </p>
                ) : serverProbe ? (
                  <p
                    className={`sync-api-result${serverProbe.online ? ' is-success' : ' is-error'}`}
                    role={serverProbe.online ? 'status' : 'alert'}
                  >
                    {serverProbe.online
                      ? tr('syncSettings.apiOnlineConexaoVerificada')
                      : tr('syncSettings.servidorSyncNaoEncontrado')}
                  </p>
                ) : (
                  <p className="setting-description">{tr('syncSettings.testeARotaAntesDe')}</p>
                )}
              </div>
              {serverProbe?.online && serverProbe.help && (
                <details className="sync-api-about" key={serverProbe.apiUrl}>
                  <summary>{tr('syncSettings.sobreAApi')}</summary>
                  <p className="setting-description sync-help">{serverProbe.help}</p>
                </details>
              )}
            </div>
            {hasToken && serverProbe?.online && operation !== 'test-route' && (
              <div className="sync-warning sync-route-warning">
                <div className="sync-route-warning-heading">
                  <ShieldAlert size={16} aria-hidden="true" />
                  <div>
                    <strong>{tr('syncSettings.oTokenAtualSeraDesacoplado')}</strong>
                    <p>{tr('syncSettings.estePerfilFicaraSemToken')}</p>
                  </div>
                </div>
                <div className="sync-route-backup">
                  {hasToken && (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={busy}
                      onClick={() => void copyToken()}
                    >
                      <Copy size={14} />
                      {tr('syncSettings.copiarTokenAntigo')}
                    </Button>
                  )}
                  <p>{tr('syncSettings.guardeOTokenEmUm')}</p>
                </div>
                <div className="sync-route-confirmation">
                  <Checkbox
                    checked={serverAcknowledged}
                    onChange={setServerAcknowledged}
                    disabled={busy}
                  >
                    {tr('syncSettings.entendiQuePrecisoCadastrarOu')}
                  </Checkbox>
                </div>
              </div>
            )}
            <div className="profile-form-footer sync-route-footer">
              {!serverProbe?.online ? (
                <p className="setting-description">
                  {operation === 'test-route'
                    ? tr('syncSettings.aguardeOTesteDaRota')
                    : tr('syncSettings.testeARotaParaContinuar')}
                </p>
              ) : hasToken && !serverAcknowledged ? (
                <p className="setting-description">
                  {tr('syncSettings.confirmeOAvisoParaContinuar')}
                </p>
              ) : null}
              <div className="profile-form-submit">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => setServerOpen(false)}
                >
                  {tr('texts.cancelar')}
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  disabled={
                    busy ||
                    !serverProbe?.online ||
                    (hasToken && !serverAcknowledged) ||
                    !serverDraft.trim() ||
                    serverDraft.trim() === status.apiUrl
                  }
                >
                  {operation === 'save-route'
                    ? tr('taskBoard.salvando')
                    : tr('syncSettings.adicionarServidor')}
                </Button>
              </div>
            </div>
          </form>
        </Modal>
      )}

      {attachOpen && (
        <Modal
          title={tr('syncSettings.acoplarToken')}
          busy={operation === 'attach'}
          onClose={() => setAttachOpen(false)}
        >
          <form
            className="profile-form"
            onSubmit={(event) => {
              event.preventDefault()
              void attachToken()
            }}
          >
            <div className="profile-form-field">
              <label htmlFor="sync-attach-token">{tr('syncSettings.tokenExistente')}</label>
              <Input
                id="sync-attach-token"
                type="password"
                autoComplete="off"
                spellCheck={false}
                placeholder={tr('syncSettings.coleOToken')}
                value={attachValue}
                autoFocus
                disabled={operation === 'attach'}
                onChange={(event) => {
                  setAttachValue(event.target.value)
                  setAttachError('')
                }}
              />
              <p className="setting-description">{tr('syncSettings.coleOTokenGeradoEm')}</p>
            </div>
            {attachError && (
              <p className="setting-feedback error" role="alert">
                {attachError}
              </p>
            )}
            <div className="profile-form-footer">
              <div className="profile-form-submit">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={operation === 'attach'}
                  onClick={() => setAttachOpen(false)}
                >
                  {tr('texts.cancelar')}
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  disabled={operation === 'attach' || !attachValue.trim()}
                >
                  {operation === 'attach'
                    ? tr('syncSettings.acoplando')
                    : tr('syncSettings.acoplar')}
                </Button>
              </div>
            </div>
          </form>
        </Modal>
      )}

      {confirm === 'commit' && (
        <ConfirmationDialog
          title={tr('syncQuickActions.enviarDadosCommit2')}
          message={tr('syncQuickActions.oUltimoDadoSalvoNo')}
          confirmLabel={tr('syncQuickActions.enviarDados')}
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            setConfirm(null)
            void commit()
          }}
        />
      )}
      {confirm === 'detach' && (
        <ConfirmationDialog
          title={tr('syncSettings.desacoplarToken2')}
          message={tr('syncSettings.oTokenSeraRemovidoApenas')}
          confirmLabel={tr('syncSettings.desacoplar')}
          destructive={false}
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            setConfirm(null)
            void detachToken()
          }}
        />
      )}
      {confirm === 'delete' && (
        <ConfirmationDialog
          title={tr('syncSettings.apagarToken2')}
          message={tr('syncSettings.oTokenEOUltimo')}
          confirmLabel={tr('syncSettings.apagarToken')}
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            setConfirm(null)
            void deleteRemoteToken()
          }}
        />
      )}
      {warning && (
        <Modal
          title={warning.title}
          attention={warning.error}
          descriptionId={warningMessageId}
          onClose={() => setWarning(null)}
        >
          <div className={`confirmation-dialog-body${warning.error ? ' is-destructive' : ''}`}>
            <span className="confirmation-dialog-icon" aria-hidden="true">
              <ShieldAlert size={17} />
            </span>
            <p className="confirmation-dialog-message" id={warningMessageId}>
              {warning.message}
            </p>
          </div>
          <div className="confirmation-dialog-actions">
            <Button type="button" variant="primary" onClick={() => setWarning(null)}>
              {tr('syncSettings.entendi')}
            </Button>
          </div>
        </Modal>
      )}
    </ContentSection>
  )
}
