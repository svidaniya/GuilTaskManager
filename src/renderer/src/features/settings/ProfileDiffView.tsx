import { useMemo, useState } from 'react'
import { ChevronDown, Search, X } from 'lucide-react'
import type { SyncDiffItem, SyncPullPreview } from '../../../../shared/sync'
import { tr } from '../../../../shared/i18n'

const DIFF_FIELD_LABELS: Record<string, string> = {
  title: tr('profileDiffView.titulo'),
  statusName: 'status',
  description: tr('profileDiffView.descricao'),
  startAt: tr('profileDiffView.inicio'),
  dueAt: tr('profileDiffView.prazo'),
  estimatedSeconds: tr('profileDiffView.tempoEstimado'),
  priority: tr('profileDiffView.prioridade'),
  completedAt: tr('profileDiffView.conclusao'),
  completeWhenSubtasksComplete: tr('profileDiffView.conclusaoPorSubtarefas'),
  parentTaskId: tr('profileDiffView.tarefaPai'),
  position: tr('profileDiffView.posicao'),
  color: tr('profileDiffView.cor'),
  name: tr('profileDiffView.nome'),
  icon: tr('profileDiffView.icone'),
  startsAt: tr('profileDiffView.inicio'),
  endsAt: tr('profileDiffView.termino'),
  status: 'status',
  items: tr('profileDiffView.itens'),
  pausedItemStates: tr('profileDiffView.pausas'),
  setupPending: tr('profileDiffView.configuracaoPendente'),
  runImmediately: tr('profileDiffView.execucaoImediata'),
  updatedAt: tr('profileDiffView.atualizacao'),
  createdAt: tr('profileDiffView.criacao'),
  taskId: tr('profileDiffView.tarefa'),
  tagId: 'tag',
  seconds: tr('profileDiffView.segundos'),
  startedAt: tr('profileDiffView.inicio'),
  endedAt: tr('profileDiffView.fim'),
  error: tr('profileDiffView.erro'),
  occurrenceAt: tr('profileDiffView.ocorrencia'),
  frequency: tr('profileDiffView.frequencia'),
  interval: tr('profileDiffView.intervalo'),
  unit: tr('profileDiffView.unidade'),
  weekdays: tr('profileDiffView.diasDaSemana'),
  dailyTime: tr('profileDiffView.horario'),
  nextRunAt: tr('profileDiffView.proximaExecucao'),
  addedAt: tr('profileDiffView.inclusao'),
  tagIds: 'tags',
  subtasks: tr('profileDiffView.subtarefas'),
  theme: tr('profileDiffView.tema'),
  primaryColor: tr('profileDiffView.corPrimaria'),
  customPrimaryColors: tr('profileDiffView.coresPersonalizadas'),
  density: tr('profileDiffView.densidade'),
  reduceMotion: tr('profileDiffView.reduzirAnimacoes'),
  customCursor: tr('profileDiffView.cursorDoAplicativo'),
  board: tr('profileDiffView.mural'),
  uiSoundsEnabled: tr('profileDiffView.sonsDaInterface'),
  uiSoundsVolume: tr('profileDiffView.volumeDosSons'),
  workspaceMusicEnabled: tr('profileDiffView.musicaDaAplicacao'),
  workspaceMusicVolume: tr('profileDiffView.volumeDaMusica'),
  workspaceMusicEffects: tr('profileDiffView.efeitosDaMusica'),
  workspaceBackgroundOpacity: tr('profileDiffView.opacidadeDoFundo'),
  workspaceBackgroundBlur: tr('profileDiffView.desfoqueDoFundo'),
  workspaceBackgroundScope: tr('profileDiffView.escopoDoFundo'),
  humanDateLabels: tr('profileDiffView.rotulosDeData'),
  humanDateRange: tr('profileDiffView.intervaloDeDatas'),
  initialView: tr('profileDiffView.visualizacaoInicial'),
  taskOrganization: tr('profileDiffView.organizacaoDasTarefas'),
  taskReminders: tr('profileDiffView.lembretes'),
  priorities: tr('profileDiffView.prioridades')
}

function diffFieldLabel(field: string): string {
  return DIFF_FIELD_LABELS[field] ?? field
}

type DiffKind = 'added' | 'removed' | 'updated'

const DIFF_SECTIONS: { kind: DiffKind; title: string; statLabel: string }[] = [
  {
    kind: 'added',
    title: tr('profileDiffView.vaoEntrar'),
    statLabel: tr('profileDiffView.entram')
  },
  { kind: 'removed', title: tr('profileDiffView.vaoSair'), statLabel: tr('profileDiffView.saem') },
  {
    kind: 'updated',
    title: tr('profileDiffView.vaoAtualizar'),
    statLabel: tr('profileDiffView.atualizam')
  }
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

export function ProfileDiffView({
  preview
}: {
  preview: Pick<SyncPullPreview, 'groups' | 'totals'>
}): React.JSX.Element {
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
      <div className="sync-diff-stats" aria-label={tr('profileDiffView.resumoDasMudancas')}>
        {DIFF_SECTIONS.map(({ kind, statLabel }) => (
          <div className={`sync-diff-stat is-${kind}`} key={kind}>
            <span>{statLabel}</span>
            <strong>{preview.totals[kind]}</strong>
          </div>
        ))}
        {preview.totals.unchanged > 0 && (
          <div className="sync-diff-stat is-unchanged">
            <span>{tr('profileDiffView.semAlteracao')}</span>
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
            placeholder={tr('profileDiffView.buscarNasMudancas')}
            aria-label={tr('profileDiffView.buscarNasMudancas2')}
            onChange={(event) => updateQuery(event.target.value)}
          />
          {query && (
            <button
              type="button"
              className="sync-diff-search-clear"
              aria-label={tr('profileDiffView.limparBusca')}
              onClick={() => updateQuery('')}
            >
              <X size={14} />
            </button>
          )}
        </label>
        {normalizedQuery && (
          <span className="sync-diff-result-count" role="status">
            {tr('profileDiffView.deMudanca', { matchedTotal, totalChanges })}
            {totalChanges === 1 ? '' : 's'}
          </span>
        )}
      </div>

      {normalizedQuery && matchedTotal === 0 ? (
        <p className="sync-diff-empty">
          {tr('profileDiffView.nenhumaMudancaEncontradaPara', { v: query.trim() })}
        </p>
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
                                  {tr('profileDiffView.mostrarMaisRestante', { remaining })}
                                  {remaining === 1 ? '' : 's'})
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
                                  {tr('profileDiffView.mostrarMenos')}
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
