import { createContext, useContext } from 'react'
import type { WorkspaceSummary } from '../../../../shared/workspace'

export interface WorkspaceContextValue {
  workspaces: WorkspaceSummary[]
  activeWorkspaceId: string
  activeWorkspace: WorkspaceSummary | null
  loading: boolean
  error: string
  persistenceError: string | null
  selectWorkspace: (id: string) => void
  refresh: () => Promise<void>
  dismissPersistenceError: () => void
}

export const WorkspaceContext = createContext<WorkspaceContextValue | null>(null)

export function useWorkspaces(): WorkspaceContextValue {
  const context = useContext(WorkspaceContext)
  if (!context) throw new Error('useWorkspaces deve ser usado dentro de WorkspaceProvider.')
  return context
}

export function useActiveWorkspace(): WorkspaceSummary {
  const { activeWorkspace } = useWorkspaces()
  if (!activeWorkspace) throw new Error('O workspace ativo ainda não foi carregado.')
  return activeWorkspace
}
