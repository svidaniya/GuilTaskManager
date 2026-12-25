import { useContext } from 'react'
import type { Task } from '../../../../shared/task'
import { TaskOriginContext } from './originContext'
import { useWorkspaces } from '../workspaces/workspaceContext'
import { WorkspaceIconGlyph } from '../workspaces/workspaceIcons'
import { displayName, tr } from '../../../../shared/i18n'

export function TaskOrigin({ task }: { task: Task }): React.JSX.Element | null {
  const workspace = useContext(TaskOriginContext).get(task.workspaceId)
  const { selectWorkspace } = useWorkspaces()
  if (!workspace) return null
  return (
    <button
      type="button"
      className="task-origin"
      title={tr('taskOrigin.irParaOWorkspace', { name: workspace.name })}
      onClick={(event) => {
        event.stopPropagation()
        selectWorkspace(workspace.id)
      }}
    >
      <WorkspaceIconGlyph icon={workspace.icon} size={11} />
      {displayName(workspace.name)}
    </button>
  )
}
