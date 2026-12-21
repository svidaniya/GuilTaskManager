import { createContext, useContext } from 'react'
import type {
  WorkspaceDeleteResult,
  WorkspaceInput,
  WorkspaceList,
  WorkspaceSummary
} from '../../../../shared/workspace'

export interface WorkspaceContextValue {
  workspaces: WorkspaceSummary[]
  activeWorkspaceId: string
  contentWorkspaceId: string
  loadingWorkspaceId: string | null
  activeWorkspace: WorkspaceSummary | null
  loading: boolean
  error: string
  persistenceError: string | null
  pomodoroRunning: boolean
  setPomodoroRunning: (running: boolean) => void
  registerPomodoroReset: (handler: () => Promise<void>) => () => void
  resetPomodoroForWorkspaceSwitch: () => Promise<void>
  selectWorkspace: (id: string) => boolean
  prefetchWorkspace: (id: string) => void
  refresh: () => Promise<void>
  refreshWorkspaces: () => Promise<WorkspaceList | null>
  createWorkspace: (input: WorkspaceInput) => Promise<WorkspaceSummary>
  updateWorkspace: (id: string, input: Partial<WorkspaceInput>) => Promise<WorkspaceSummary>
  deleteWorkspace: (id: string) => Promise<WorkspaceDeleteResult>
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

export function useContentWorkspace(): WorkspaceSummary {
  const { workspaces, contentWorkspaceId } = useWorkspaces()
  const workspace = workspaces.find((item) => item.id === contentWorkspaceId)
  if (!workspace) throw new Error('O conteúdo do workspace ainda não foi carregado.')
  return workspace
}
