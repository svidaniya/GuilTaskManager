import { LayoutGrid } from 'lucide-react'
import type { WorkspaceIcon } from '../../../../shared/workspace'
import { workspaceIconMap } from './workspaceIconMap'

export function WorkspaceIconGlyph({
  icon,
  size = 15,
  strokeWidth = 1.9
}: {
  icon: WorkspaceIcon
  size?: number
  strokeWidth?: number
}): React.JSX.Element {
  const Icon = workspaceIconMap[icon] ?? LayoutGrid
  return <Icon size={size} strokeWidth={strokeWidth} aria-hidden="true" />
}
