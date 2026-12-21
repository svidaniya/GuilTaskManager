import { GENERAL_WORKSPACE } from '../shared/workspace'

export function defaultWorkspaceId(): string {
  return GENERAL_WORKSPACE.id
}

export function generalWorkspaceData(): {
  id: string
  name: string
  icon: string
  description: string
  isDefault: boolean
} {
  return {
    id: GENERAL_WORKSPACE.id,
    name: GENERAL_WORKSPACE.name,
    icon: GENERAL_WORKSPACE.icon,
    description: GENERAL_WORKSPACE.description,
    isDefault: GENERAL_WORKSPACE.isDefault
  }
}
