import { createContext, useContext } from 'react'
import type {
  WorkspaceDeleteResult,
  WorkspaceInput,
  WorkspaceList,
  WorkspaceSummary
} from '../../../../shared/workspace'
import { tr } from '../../../../shared/i18n'

export interface WorkspaceContextValue {
  workspaces: WorkspaceSummary[]
  activeWorkspaceId: string
  contentWorkspaceId: string
  loadingWorkspaceId: string | null
  activeWorkspace: WorkspaceSummary | null
  loading: boolean
  error: string
  persistenceError: string | null
  runningPomodoroWorkspaceId: string | null
  setRunningPomodoroWorkspaceId: (workspaceId: string | null) => void
  activeTrackerWorkspaceId: string | null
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
  if (!context) throw new Error(tr('workspaceContext.useworkspacesDeveSerUsadoDentro'))
  return context
}

export function useActiveWorkspace(): WorkspaceSummary {
  const { activeWorkspace } = useWorkspaces()
  if (!activeWorkspace) throw new Error(tr('workspaceContext.oWorkspaceAtivoAindaNao'))
  return activeWorkspace
}

export function useContentWorkspace(): WorkspaceSummary {
  const { workspaces, contentWorkspaceId } = useWorkspaces()
  const workspace = workspaces.find((item) => item.id === contentWorkspaceId)
  if (!workspace) throw new Error(tr('workspaceContext.oConteudoDoWorkspaceAinda'))
  return workspace
}
