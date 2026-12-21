export const GENERAL_WORKSPACE_ID = 'general'
export const ACTIVE_WORKSPACE_SETTING_KEY = 'workspaces.activeId'

export const GENERAL_WORKSPACE = {
  id: GENERAL_WORKSPACE_ID,
  name: 'Geral',
  icon: 'LayoutGrid',
  description: 'Tarefas sem um contexto específico.',
  isDefault: true
} as const

export const workspaceIcons = [
  'LayoutGrid',
  'Briefcase',
  'GraduationCap',
  'Home',
  'Heart',
  'Dumbbell',
  'BookOpen',
  'Coffee',
  'Code2',
  'Target',
  'ListChecks',
  'CalendarDays',
  'Users',
  'Wallet',
  'Plane'
] as const

export type WorkspaceIcon = (typeof workspaceIcons)[number]

export interface WorkspaceInput {
  name: string
  icon: WorkspaceIcon
  description?: string
}

export interface Workspace {
  id: string
  name: string
  icon: WorkspaceIcon
  description: string
  isDefault: boolean
  createdAt: string
  updatedAt: string
}

export interface WorkspaceSummary extends Workspace {
  taskCount: number
  routineCount: number
}

export interface WorkspaceList {
  workspaces: WorkspaceSummary[]
  activeWorkspaceId: string
}

export interface WorkspaceSelection {
  activeWorkspaceId: string
}

export interface WorkspaceDeleteResult {
  deletedTaskCount: number
}
