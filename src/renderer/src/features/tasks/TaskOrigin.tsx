import { useContext } from 'react'
import type { Task } from '../../../../shared/task'
import { TaskOriginContext } from './originContext'
import { useWorkspaces } from '../workspaces/workspaceContext'
import { WorkspaceIconGlyph } from '../workspaces/workspaceIcons'

export function TaskOrigin({ task }: { task: Task }): React.JSX.Element | null {
  const workspace = useContext(TaskOriginContext).get(task.workspaceId)
  const { selectWorkspace } = useWorkspaces()
  if (!workspace) return null
  return (
    <button
      type="button"
      className="task-origin"
      title={`Ir para o workspace ${workspace.name}`}
      onClick={(event) => {
        event.stopPropagation()
        selectWorkspace(workspace.id)
      }}
    >
      <WorkspaceIconGlyph icon={workspace.icon} size={11} />
      {workspace.name}
    </button>
  )
}
