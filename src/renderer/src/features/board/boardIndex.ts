import { useSyncExternalStore } from 'react'
import { data } from '../../api/data'
import { PROFILE_DATA_CHANGED_EVENT } from '../workspaces/profileDataEvent'

/** Quais tarefas têm algo no mural, compartilhado por todas as linhas das listas. */
let taskIds: ReadonlySet<string> = new Set()
const listeners = new Set<() => void>()

function publish(next: ReadonlySet<string>): void {
  taskIds = next
  for (const listener of listeners) listener()
}

let pending: number | undefined

/** Junta os pedidos de várias linhas montadas de uma vez numa consulta só. */
function scheduleRefresh(): void {
  window.clearTimeout(pending)
  pending = window.setTimeout(refresh, 100)
}

function refresh(): void {
  // Sem a lista, os atalhos só ficam escondidos; o mural continua acessível pela tarefa.
  void data.boards.taskIds().then(
    (ids) => publish(new Set(ids)),
    (error) => console.error('Falha ao consultar os murais:', error)
  )
}

function subscribe(listener: () => void): () => void {
  if (!listeners.size) {
    window.addEventListener(PROFILE_DATA_CHANGED_EVENT, refresh)
  }
  listeners.add(listener)
  // Uma linha nova pode ser de uma tarefa que acabou de nascer com mural.
  scheduleRefresh()
  return () => {
    listeners.delete(listener)
    if (!listeners.size) window.removeEventListener(PROFILE_DATA_CHANGED_EVENT, refresh)
  }
}

export function setBoardPresence(taskId: string, present: boolean): void {
  if (taskIds.has(taskId) === present) return
  const next = new Set(taskIds)
  if (present) next.add(taskId)
  else next.delete(taskId)
  publish(next)
}

export function useHasBoard(taskId: string): boolean {
  return useSyncExternalStore(subscribe, () => taskIds.has(taskId))
}
