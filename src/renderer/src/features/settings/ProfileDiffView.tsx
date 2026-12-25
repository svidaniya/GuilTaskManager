import { useMemo, useState } from 'react'
import { ChevronDown, Search, X } from 'lucide-react'
import type { SyncDiffItem, SyncPullPreview } from '../../../../shared/sync'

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
  customCursor: 'cursor do aplicativo',
  board: 'mural',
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
            aria-label="Buscar nas mudanças"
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
