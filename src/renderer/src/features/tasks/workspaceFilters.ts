import { data as apiData } from '../../api/data'
import { TASK_FILTERS_KEY } from '../../../../shared/preferences'
import { EMPTY_TASK_FILTERS, type TaskFiltersState } from './filterTasks'

type FiltersByWorkspace = Record<string, TaskFiltersState>

// Cópia em memória, para o filtro voltar na hora ao trocar de workspace.
let filtersByWorkspace: FiltersByWorkspace = {}
let loading: Promise<void> | null = null
let writes: Promise<void> = Promise.resolve()
let generation = 0

/** Chamado na troca de perfil: os filtros são de cada perfil. */
export function resetWorkspaceFilters(): void {
  generation += 1
  filtersByWorkspace = {}
  loading = null
}

function restore(value: unknown): TaskFiltersState {
  const stored = (value ?? {}) as Record<string, unknown>
  const entries = Object.entries(EMPTY_TASK_FILTERS).map(([field, empty]) => {
    const saved = stored[field]
    if (Array.isArray(empty))
      return [field, Array.isArray(saved) ? saved.filter((item) => typeof item === 'string') : []]
    return [field, typeof saved === 'string' ? saved : empty]
  })
  return Object.fromEntries(entries) as TaskFiltersState
}

export function getWorkspaceFilters(workspaceId: string): TaskFiltersState {
  return filtersByWorkspace[workspaceId] ?? { ...EMPTY_TASK_FILTERS }
}

export function loadWorkspaceFilters(workspaceId: string): Promise<TaskFiltersState> {
  const requested = generation
  loading ??= apiData.storage.get(TASK_FILTERS_KEY).then((value) => {
    if (requested !== generation || !value || typeof value !== 'object') return
    const stored = Object.entries(value).map(([id, filters]) => [id, restore(filters)])
    // O que foi alterado enquanto carregava vale mais que o salvo.
    filtersByWorkspace = { ...Object.fromEntries(stored), ...filtersByWorkspace }
  })
  return loading.then(() => getWorkspaceFilters(workspaceId))
}

export function saveWorkspaceFilters(
  workspaceId: string,
  filters: TaskFiltersState
): Promise<void> {
  filtersByWorkspace = { ...filtersByWorkspace, [workspaceId]: filters }
  const requested = generation
  // Espera o carregamento para não apagar os filtros dos outros workspaces.
  writes = writes
    .catch(() => undefined)
    .then(() => loadWorkspaceFilters(workspaceId))
    .then(() => {
      if (requested !== generation) return
      return apiData.storage.set(TASK_FILTERS_KEY, filtersByWorkspace)
    })
  return writes
}
