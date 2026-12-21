import { useCallback, useEffect, useId, useMemo, useState } from 'react'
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
  Search,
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
import { HttpError } from '../../api/client'
import { usePreferences } from './preferencesContext'
import {
  DEFAULT_SYNC_API_URL,
  isSyncOutOfDate,
  normalizeSyncApiUrl,
  normalizeSyncToken,
  type SyncApiProbe,
  type SyncDiffItem,
  type SyncPullPreview,
  type SyncPullResult,
  type SyncStatus
} from '../../../../shared/sync'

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

const TOKEN_DESCRIPTION =
  'É a chave que descriptografa seus dados e dá acesso para ler e apagar o que foi sincronizado.'
const TOKEN_WARNING =
  'Quem tiver o token pode ler e apagar seus dados. Não compartilhe em prints, mensagens ou repositórios.'

const OPERATION_LABEL: Record<Exclude<Operation, null>, string> = {
  'save-route': 'Salvando rota',
  'test-route': 'Testando API',
  'paste-route': 'Colando rota',
  create: 'Criando token',
  attach: 'Acoplando token',
  detach: 'Desacoplando token',
  delete: 'Apagando token',
  reveal: 'Lendo token',
  copy: 'Copiando token',
  commit: 'Enviando dados',
  'preview-pull': 'Analisando pull',
  pull: 'Baixando dados'
}

const COOLDOWN_ACTION: Record<Exclude<Operation, null>, string> = {
  'save-route': 'alterar o servidor',
  'test-route': 'testar a rota',
  'paste-route': 'colar a rota',
  create: 'criar o token',
  attach: 'acoplar o token',
  detach: 'desacoplar o token',
  delete: 'apagar o token',
  reveal: 'mostrar o token',
  copy: 'copiar o token',
  commit: 'enviar os dados',
  'preview-pull': 'analisar o pull',
  pull: 'baixar os dados'
}

function formatTimestamp(value: string | null): string {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isFinite(date.getTime()) ? date.toLocaleString('pt-BR') : value
}

const DIFF_FIELD_LABELS: Record<string, string> = {
  title: 'título',
  statusName: 'status',
  description: 'descrição',
  startAt: 'início',
  dueAt: 'prazo',
  estimatedSeconds: 'tempo estimado',
  priority: 'prioridade',
  completedAt: 'conclusão',
  completeWhenSubtasksComplete: 'conclusão por subtarefas',
  parentTaskId: 'tarefa pai',
  position: 'posição',
  color: 'cor',
  name: 'nome',
  icon: 'ícone',
  startsAt: 'início',
  endsAt: 'término',
  status: 'status',
  items: 'itens',
  pausedItemStates: 'pausas',
  setupPending: 'configuração pendente',
  runImmediately: 'execução imediata',
  updatedAt: 'atualização',
  createdAt: 'criação',
  taskId: 'tarefa',
  tagId: 'tag',
  seconds: 'segundos',
  startedAt: 'início',
  endedAt: 'fim',
  error: 'erro',
  occurrenceAt: 'ocorrência',
  frequency: 'frequência',
  interval: 'intervalo',
  unit: 'unidade',
  weekdays: 'dias da semana',
  dailyTime: 'horário',
  nextRunAt: 'próxima execução',
  addedAt: 'inclusão',
  tagIds: 'tags',
  subtasks: 'subtarefas',
  theme: 'tema',
  primaryColor: 'cor primária',
  customPrimaryColors: 'cores personalizadas',
  density: 'densidade',
  reduceMotion: 'reduzir animações',
  uiSoundsEnabled: 'sons da interface',
  uiSoundsVolume: 'volume dos sons',
  workspaceMusicEnabled: 'música da aplicação',
  workspaceMusicVolume: 'volume da música',
  workspaceMusicEffects: 'efeitos da música',
  workspaceBackgroundOpacity: 'opacidade do fundo',
  workspaceBackgroundBlur: 'desfoque do fundo',
  workspaceBackgroundScope: 'escopo do fundo',
  humanDateLabels: 'rótulos de data',
  humanDateRange: 'intervalo de datas',
  initialView: 'visualização inicial',
  taskOrganization: 'organização das tarefas',
  taskReminders: 'lembretes',
  priorities: 'prioridades'
}

function diffFieldLabel(field: string): string {
  return DIFF_FIELD_LABELS[field] ?? field
}

type DiffKind = 'added' | 'removed' | 'updated'

const DIFF_SECTIONS: { kind: DiffKind; title: string; statLabel: string }[] = [
  { kind: 'added', title: 'Vão entrar', statLabel: 'Entram' },
  { kind: 'removed', title: 'Vão sair', statLabel: 'Saem' },
  { kind: 'updated', title: 'Vão atualizar', statLabel: 'Atualizam' }
]
const DIFF_PAGE_SIZE = 8
const DIFF_PAGE_INCREMENT = 20

interface FilteredDiffGroup {
  key: string
  label: string
  items: SyncDiffItem[]
  total: number
}

function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt-BR')
    .trim()
}

function PullDiffView({ preview }: { preview: SyncPullPreview }): React.JSX.Element {
  const [query, setQuery] = useState('')
  const [collapsed, setCollapsed] = useState<Partial<Record<DiffKind, boolean>>>({})
  const [visibleCounts, setVisibleCounts] = useState<Record<string, number>>({})
  const normalizedQuery = normalizeSearchText(query)

  function updateQuery(next: string): void {
    setQuery(next)
    setVisibleCounts({})
  }

  const byKind = useMemo(() => {
    const result: Record<DiffKind, FilteredDiffGroup[]> = { added: [], removed: [], updated: [] }
    for (const { kind } of DIFF_SECTIONS) {
      result[kind] = preview.groups
        .map((group) => ({
          key: group.key,
          label: group.label,
          total: group[kind].length,
          items: group[kind].filter((item) => {
            if (!normalizedQuery) return true
            const searchable = normalizeSearchText(
              `${item.label} ${(item.fields ?? []).map(diffFieldLabel).join(' ')} ${group.label}`
            )
            return searchable.includes(normalizedQuery)
          })
        }))
        .filter((group) => group.items.length > 0)
    }
    return result
  }, [preview.groups, normalizedQuery])

  const totalChanges = preview.totals.added + preview.totals.removed + preview.totals.updated
  const matchedTotal = DIFF_SECTIONS.reduce(
    (sum, { kind }) =>
      sum + byKind[kind].reduce((partial, group) => partial + group.items.length, 0),
    0
  )

  return (
    <>
      <div className="sync-diff-stats" aria-label="Resumo das mudanças">
        {DIFF_SECTIONS.map(({ kind, statLabel }) => (
          <div className={`sync-diff-stat is-${kind}`} key={kind}>
            <span>{statLabel}</span>
            <strong>{preview.totals[kind]}</strong>
          </div>
        ))}
        {preview.totals.unchanged > 0 && (
          <div className="sync-diff-stat is-unchanged">
            <span>Sem alteração</span>
            <strong>{preview.totals.unchanged}</strong>
          </div>
        )}
      </div>

      <div className="sync-diff-toolbar">
        <label className="sync-diff-search">
          <Search size={15} aria-hidden="true" />
          <input
            type="text"
            value={query}
            spellCheck={false}
            placeholder="Buscar nas mudanças…"
            aria-label="Buscar nas mudanças do pull"
            onChange={(event) => updateQuery(event.target.value)}
          />
          {query && (
            <button
              type="button"
              className="sync-diff-search-clear"
              aria-label="Limpar busca"
              onClick={() => updateQuery('')}
            >
              <X size={14} />
            </button>
          )}
        </label>
        {normalizedQuery && (
          <span className="sync-diff-result-count" role="status">
            {matchedTotal} de {totalChanges} mudança{totalChanges === 1 ? '' : 's'}
          </span>
        )}
      </div>

      {normalizedQuery && matchedTotal === 0 ? (
        <p className="sync-diff-empty">Nenhuma mudança encontrada para “{query.trim()}”.</p>
      ) : (
        <div className="sync-diff-sections">
          {DIFF_SECTIONS.map(({ kind, title }) => {
            const groups = byKind[kind]
            if (!groups.length) return null
            const sectionTotal = groups.reduce((sum, group) => sum + group.items.length, 0)
            const isCollapsed = collapsed[kind] ?? false
            return (
              <section className={`sync-diff-section is-${kind}`} key={kind}>
                <button
                  type="button"
                  className="sync-diff-section-toggle"
                  aria-expanded={!isCollapsed}
                  onClick={() => setCollapsed((current) => ({ ...current, [kind]: !isCollapsed }))}
                >
                  <span className={`sync-diff-marker is-${kind}`} aria-hidden="true">
                    {kind === 'added' ? '+' : kind === 'removed' ? '−' : '~'}
                  </span>
                  <span className="sync-diff-section-title">{title}</span>
                  <span className="sync-diff-section-count">
                    {normalizedQuery
                      ? `${sectionTotal} de ${preview.totals[kind]}`
                      : preview.totals[kind]}
                  </span>
                  <ChevronDown size={15} className="sync-diff-chevron" aria-hidden="true" />
                </button>
                {!isCollapsed && (
                  <div className="sync-diff-section-body">
                    {groups.map((group) => {
                      const storageKey = `${kind}:${group.key}`
                      const limit = visibleCounts[storageKey] ?? DIFF_PAGE_SIZE
                      const visibleItems = group.items.slice(0, limit)
                      const remaining = group.items.length - visibleItems.length
                      return (
                        <div className="sync-diff-group" key={group.key}>
                          <div className="sync-diff-group-head">
                            <span className="sync-diff-group-name">{group.label}</span>
                            <span className="sync-diff-group-count">
                              {group.items.length === group.total
                                ? group.total
                                : `${group.items.length} de ${group.total}`}
                            </span>
                          </div>
                          <ul className="sync-diff-list">
                            {visibleItems.map((item) => (
                              <li key={item.id} className={`is-${kind}`}>
                                <span className={`sync-diff-marker is-${kind}`} aria-hidden="true">
                                  {kind === 'added' ? '+' : kind === 'removed' ? '−' : '~'}
                                </span>
                                <span className="sync-diff-item-label">{item.label}</span>
                                {kind === 'updated' && item.fields && item.fields.length > 0 && (
                                  <span className="sync-diff-fields">
                                    {item.fields.map((field) => (
                                      <span className="sync-diff-field" key={field}>
                                        {diffFieldLabel(field)}
                                      </span>
                                    ))}
                                  </span>
                                )}
                              </li>
                            ))}
                          </ul>
                          {group.items.length > DIFF_PAGE_SIZE && (
                            <div className="sync-diff-more">
                              {remaining > 0 ? (
                                <button
                                  type="button"
                                  className="sync-diff-more-button"
                                  onClick={() =>
                                    setVisibleCounts((current) => ({
                                      ...current,
                                      [storageKey]: limit + DIFF_PAGE_INCREMENT
                                    }))
                                  }
                                >
                                  Mostrar mais ({remaining} restante{remaining === 1 ? '' : 's'})
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  className="sync-diff-more-button"
                                  onClick={() =>
                                    setVisibleCounts((current) => ({
                                      ...current,
                                      [storageKey]: DIFF_PAGE_SIZE
                                    }))
                                  }
                                >
                                  Mostrar menos
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </section>
            )
          })}
        </div>
      )}
    </>
  )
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
  const [pullApplied, setPullApplied] = useState(false)
  const [pullPreview, setPullPreview] = useState<SyncPullPreview | null>(null)
  const [tokenExpanded, setTokenExpanded] = useState<boolean | null>(null)
  const tokenContentId = useId()
  const pullPreviewMessageId = useId()
  const pullRestartMessageId = useId()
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
            cause instanceof Error ? cause.message : 'Não foi possível consultar a sincronização.'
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
            cause instanceof Error ? cause.message : 'Não foi possível consultar a sincronização.'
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
      setPullApplied(false)
      setPullPreview(null)
    }
  }

  async function run(
    op: Exclude<Operation, null>,
    task: () => Promise<void>,
    onError?: (message: string) => void
  ): Promise<boolean> {
    setOperation(op)
    setFeedback(null)
    if (op !== 'pull') setPullApplied(false)
    try {
      await task()
      return true
    } catch (cause) {
      const message =
        cause instanceof Error ? cause.message : 'Não foi possível concluir a operação.'
      if (
        cause instanceof HttpError &&
        (cause.status === 429 || cause.code === 'SYNC_RATE_LIMITED')
      ) {
        const wait = /Tente novamente em (.+?)\.?$/.exec(message)?.[1] ?? 'alguns instantes'
        setWarning({
          title: 'Aguarde antes de tentar novamente',
          message: `Não foi possível ${COOLDOWN_ACTION[op]} no momento. Aguarde ${wait} antes de tentar novamente.`
        })
        return false
      }
      if (
        message === 'O token é inválido.' ||
        (cause instanceof HttpError &&
          (cause.code === 'SYNC_UNAUTHORIZED' ||
            (op === 'attach' && cause.code === 'VALIDATION_ERROR')))
      ) {
        setWarning({ title: 'Token inválido', message, error: true })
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
        if (!text) throw new Error('A área de transferência não contém texto para colar.')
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
      setServerError(cause instanceof Error ? cause.message : 'Rota inválida.')
      return
    }
    if (normalized === status?.apiUrl) {
      setServerError('Informe uma API diferente da atual.')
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
        () => setServerError('Servidor Sync não encontrado.')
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
              ? 'Não foi possível salvar a rota da API. A rota anterior foi mantida, mas o token já foi desacoplado. Acople-o novamente ou tente salvar outra vez.'
              : 'Não foi possível salvar a rota da API. A rota anterior foi mantida. Tente novamente.'
          )
        }
        setServerDraft(normalized)
        setFeedback({
          error: false,
          message:
            'API alterada. Este perfil está sem token. Cadastre ou acople um token para sincronizar.'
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
        title: 'Token gerado com sucesso',
        message:
          'Copie o token e guarde-o em um local seguro. Quem tiver essa chave poderá ler e apagar seus dados sincronizados. Não compartilhe em mensagens, prints ou repositórios. Guarde uma cópia antes de trocar de servidor ou desacoplar o token; o servidor só o devolve na criação.'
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
        setFeedback({ error: false, message: 'Token acoplado.' })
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
      setFeedback({ error: false, message: 'Token desacoplado apenas deste perfil.' })
      await refreshStatus(false)
    })
  }

  async function deleteRemoteToken(): Promise<void> {
    await run('delete', async () => {
      await data.sync.deleteRemoteToken()
      setRevealedToken(null)
      setFeedback({ error: false, message: 'Token e dados apagados no servidor.' })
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
        throw new Error('Não foi possível copiar. Mostre o token e copie manualmente.')
      }
      setCopyNotice((notice) => notice + 1)
    })
  }

  async function commit(): Promise<void> {
    await run('commit', async () => {
      const result = await data.sync.commit()
      setFeedback({
        error: false,
        message: `Dados enviados. Commit local: ${formatTimestamp(
          result.lastCommitAt
        )}. Servidor: ${formatTimestamp(result.serverUpdatedAt)}.`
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
          message: 'Ainda não há dados no servidor. Nada foi alterado.'
        })
        return
      }
      setPullPreview(preview)
    })
  }

  async function pull(): Promise<void> {
    setPullPreview(null)
    await run('pull', async () => {
      const result: SyncPullResult = await data.sync.pull()
      if (!result.applied) {
        setFeedback({
          error: false,
          message: 'Ainda não há dados no servidor. Nada foi alterado.'
        })
        setPullApplied(false)
      } else {
        setPullApplied(true)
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
    statusLabel = statusLoading ? 'Verificando…' : 'Indisponível'
  } else if (!hasToken) {
    statusLabel = 'Local (Isolado)'
  } else if (status.tokenStorageError) {
    statusTone = 'danger'
    statusLabel = 'Erro no token'
  } else if (!status.online) {
    statusTone = 'danger'
    statusLabel = 'Offline'
  } else if (isSyncOutOfDate(status)) {
    statusTone = 'warning'
    statusLabel = 'Desincronizado'
  } else {
    statusTone = 'success'
    statusLabel = 'Sincronizado'
  }

  return (
    <ContentSection title="Sincronização" className="settings-content-section">
      {copyNotice > 0 && (
        <AppToast key={copyNotice} className="sync-copy-toast" onClose={() => setCopyNotice(0)}>
          <Check size={17} aria-hidden="true" />
          <span>Token copiado.</span>
          <Button
            type="button"
            variant="ghost"
            iconOnly
            aria-label="Fechar notificação"
            onClick={() => setCopyNotice(0)}
          >
            <X size={15} />
          </Button>
        </AppToast>
      )}
      <p className="setting-description">
        Envia e recebe os dados deste perfil pelo servidor de sincronização. O JSON é criptografado
        no app; o servidor guarda apenas a última versão.
      </p>

      <section className="sync-server-section" aria-labelledby="sync-server-title">
        <div className="sync-server-row">
          <div className="sync-server-copy">
            <span className="preference-label" id="sync-server-title">
              Servidor Sync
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
                    {status.help ?? 'A API não informou uma mensagem de ajuda.'}
                  </p>
                )}
              </>
            ) : (
              <p className="setting-description">Sincronização desligada.</p>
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
                    aria-label="Tentar conexão"
                    title="Tentar conexão"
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
                  aria-label="Editar Servidor Sync"
                  title="Editar Servidor Sync"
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
              aria-label="Ativar sincronização"
              title={syncEnabled ? 'Desligar sincronização' : 'Ligar sincronização'}
              disabled={busy || saving}
              onClick={() => void toggleSync()}
            >
              <Power size={16} />
            </Button>
          </div>
        </div>
      </section>

      {syncEnabled && !status && statusLoading && (
        <p className="setting-feedback" role="status">
          Consultando a API de sincronização…
        </p>
      )}
      {syncEnabled && !status && !statusLoading && (
        <div className="sync-retry">
          <p className="setting-feedback error" role="alert">
            {feedback?.error
              ? feedback.message
              : 'Não foi possível consultar a API de sincronização.'}
          </p>
          <Button type="button" variant="outline" onClick={() => void refreshStatus()}>
            <RefreshCw size={16} />
            Tentar novamente
          </Button>
        </div>
      )}

      {syncEnabled && status?.online && (
        <section className="sync-state-block" aria-labelledby="sync-state-title">
          <div className="sync-state-header">
            <h3 className="sync-subheading" id="sync-state-title">
              Estado
            </h3>
            <StatusPill tone={statusTone}>{statusLabel}</StatusPill>
          </div>

          {status && (
            <>
              <dl className="sync-meta-list">
                <div className="sync-meta-row">
                  <dt>Último dado no servidor</dt>
                  <dd>{formatTimestamp(status.serverLastCommitAt)}</dd>
                </div>
                <div className="sync-meta-row">
                  <dt>Último commit deste app</dt>
                  <dd>{formatTimestamp(status.lastCommitAt)}</dd>
                </div>
                <div className="sync-meta-row">
                  <dt>Último pull deste app</dt>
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
                    Envios e recebimentos ficam disponíveis após cadastrar um token.
                  </span>
                )}
                <Button
                  className="sync-refresh"
                  type="button"
                  variant="outline"
                  iconOnly
                  disabled={statusLoading || busy}
                  aria-label="Atualizar status"
                  title="Atualizar status"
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
                Token de acesso
              </span>
              <ChevronDown size={15} aria-hidden="true" />
            </button>
            <div className="sync-subsection-content" id={tokenContentId} hidden={!tokenIsExpanded}>
              <p className="setting-description">{TOKEN_DESCRIPTION}</p>
              {hasToken ? (
                <div className="sync-token-field">
                  <Input
                    aria-label="Token de acesso"
                    readOnly
                    spellCheck={false}
                    value={revealedToken ?? '•'.repeat(28)}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    iconOnly
                    disabled={busy}
                    aria-label={revealedToken ? 'Ocultar token' : 'Mostrar token'}
                    title={revealedToken ? 'Ocultar token' : 'Mostrar token'}
                    onClick={() => void toggleReveal()}
                  >
                    {revealedToken ? <EyeOff size={16} /> : <Eye size={16} />}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    iconOnly
                    disabled={busy}
                    aria-label="Copiar token"
                    title="Copiar token"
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
                    Cadastrar token
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busy || statusLoading || storageBlocked}
                    onClick={openAttach}
                  >
                    Acoplar token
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
                    Zona de perigo
                  </h4>
                  <div className="sync-danger-row">
                    <div>
                      <span className="preference-label">Desacoplar token</span>
                      <p className="setting-description">
                        Remove o token deste app. Os dados no servidor continuam lá.
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={busy}
                      onClick={() => setConfirm('detach')}
                    >
                      <Unplug size={16} />
                      Desacoplar
                    </Button>
                  </div>
                  <div className="sync-danger-row">
                    <div>
                      <span className="preference-label">Apagar token</span>
                      <p className="setting-description">
                        Apaga o token e os dados sincronizados no servidor. Não dá para desfazer.
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="destructive"
                      disabled={busy}
                      onClick={() => setConfirm('delete')}
                    >
                      <Trash2 size={16} />
                      Apagar token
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
          title="Prévia do pull"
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
                ? 'Estas são as mudanças que o pull fará neste perfil em relação aos dados atuais. O nome deste perfil não será alterado.'
                : 'Os dados locais já estão iguais aos do servidor. Nada será alterado.'}
            </p>
          </div>
          {pullPreview.hasChanges && <PullDiffView preview={pullPreview} />}
          <div className="confirmation-dialog-actions">
            {pullPreview.hasChanges ? (
              <>
                <Button
                  data-sound="back"
                  type="button"
                  variant="outline"
                  onClick={() => setPullPreview(null)}
                >
                  Cancelar
                </Button>
                <Button type="button" variant="primary" onClick={() => void pull()}>
                  <CloudDownload size={16} />
                  Baixar e substituir
                </Button>
              </>
            ) : (
              <Button
                data-sound="back"
                type="button"
                variant="primary"
                onClick={() => setPullPreview(null)}
              >
                Fechar
              </Button>
            )}
          </div>
        </Modal>
      )}

      {pullApplied && (
        <Modal
          title="Reiniciar aplicativo?"
          descriptionId={pullRestartMessageId}
          closable={false}
          onClose={() => undefined}
        >
          <div className="confirmation-dialog-body">
            <span className="confirmation-dialog-icon" aria-hidden="true">
              <RefreshCw size={17} />
            </span>
            <p className="confirmation-dialog-message" id={pullRestartMessageId}>
              Os dados do servidor foram importados. Reinicie o aplicativo para ver as mudanças.
            </p>
          </div>
          <div className="confirmation-dialog-actions">
            <Button type="button" variant="primary" onClick={() => window.location.reload()}>
              <RefreshCw size={16} />
              Reiniciar
            </Button>
          </div>
        </Modal>
      )}

      {serverOpen && status && (
        <Modal
          title="Servidor de sincronização"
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
              <label htmlFor="sync-api-url">Rota da API</label>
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
                    aria-label="Colar rota da API"
                    title="Colar rota da API"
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
                  Testar
                </Button>
              </div>
              <div className="sync-route-feedback" aria-busy={operation === 'test-route'}>
                {operation === 'test-route' ? (
                  <p className="sync-api-loading" role="status">
                    <LoaderCircle size={16} aria-hidden="true" />
                    Testando rota…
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
                      ? 'API online · conexão verificada'
                      : 'Servidor Sync não encontrado.'}
                  </p>
                ) : (
                  <p className="setting-description">Teste a rota antes de adicionar o servidor.</p>
                )}
              </div>
              {serverProbe?.online && serverProbe.help && (
                <details className="sync-api-about" key={serverProbe.apiUrl}>
                  <summary>Sobre a API</summary>
                  <p className="setting-description sync-help">{serverProbe.help}</p>
                </details>
              )}
            </div>
            {hasToken && serverProbe?.online && operation !== 'test-route' && (
              <div className="sync-warning sync-route-warning">
                <div className="sync-route-warning-heading">
                  <ShieldAlert size={16} aria-hidden="true" />
                  <div>
                    <strong>O token atual será desacoplado</strong>
                    <p>
                      Este perfil ficará sem token até você cadastrar ou acoplar outro. O token
                      antigo e os dados continuam no servidor anterior.
                    </p>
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
                      Copiar token antigo
                    </Button>
                  )}
                  <p>Guarde o token em um local seguro antes de continuar.</p>
                </div>
                <div className="sync-route-confirmation">
                  <Checkbox
                    checked={serverAcknowledged}
                    onChange={setServerAcknowledged}
                    disabled={busy}
                  >
                    Entendi que preciso cadastrar ou acoplar outro token.
                  </Checkbox>
                </div>
              </div>
            )}
            <div className="profile-form-footer sync-route-footer">
              {!serverProbe?.online ? (
                <p className="setting-description">
                  {operation === 'test-route'
                    ? 'Aguarde o teste da rota.'
                    : 'Teste a rota para continuar.'}
                </p>
              ) : hasToken && !serverAcknowledged ? (
                <p className="setting-description">Confirme o aviso para continuar.</p>
              ) : null}
              <div className="profile-form-submit">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => setServerOpen(false)}
                >
                  Cancelar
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
                  {operation === 'save-route' ? 'Salvando…' : 'Adicionar servidor'}
                </Button>
              </div>
            </div>
          </form>
        </Modal>
      )}

      {attachOpen && (
        <Modal
          title="Acoplar token"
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
              <label htmlFor="sync-attach-token">Token existente</label>
              <Input
                id="sync-attach-token"
                type="password"
                autoComplete="off"
                spellCheck={false}
                placeholder="Cole o token"
                value={attachValue}
                autoFocus
                disabled={operation === 'attach'}
                onChange={(event) => {
                  setAttachValue(event.target.value)
                  setAttachError('')
                }}
              />
              <p className="setting-description">
                Cole o token gerado em outro dispositivo. Ele fica guardado pelo armazenamento
                seguro do sistema neste perfil.
              </p>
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
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  disabled={operation === 'attach' || !attachValue.trim()}
                >
                  {operation === 'attach' ? 'Acoplando…' : 'Acoplar'}
                </Button>
              </div>
            </div>
          </form>
        </Modal>
      )}

      {confirm === 'commit' && (
        <ConfirmationDialog
          title="Enviar dados (commit)?"
          message="O último dado salvo no servidor será sobrescrito. Se outra máquina tiver uma versão mais recente, ela será perdida. Esta ação não pode ser desfeita."
          confirmLabel="Enviar dados"
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            setConfirm(null)
            void commit()
          }}
        />
      )}
      {confirm === 'detach' && (
        <ConfirmationDialog
          title="Desacoplar token?"
          message="O token será removido apenas deste aplicativo. Ele continuará válido no servidor; guarde-o se quiser acoplar novamente."
          confirmLabel="Desacoplar"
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
          title="Apagar token?"
          message="O token e o último pacote de dados serão apagados no servidor. Esta ação não pode ser desfeita."
          confirmLabel="Apagar token"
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
              Entendi
            </Button>
          </div>
        </Modal>
      )}
    </ContentSection>
  )
}
