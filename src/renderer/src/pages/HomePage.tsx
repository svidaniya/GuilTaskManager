import { ArrowUpRight, Layers3 } from 'lucide-react'
import { TaskWorkspace } from '../features/tasks/TaskWorkspace'

export function HomePage({
  onOpenAppearance,
  version,
  taskView,
  onTaskViewChange
}: {
  onOpenAppearance: () => void
  version: string
  taskView: 'list' | 'table' | 'kanban' | 'gantt'
  onTaskViewChange: (view: 'list' | 'table' | 'kanban' | 'gantt') => void
}): React.JSX.Element {
  return (
    <section className="page-section" aria-labelledby="page-title">
      <div className="page-heading">
        <div>
          <p className="eyebrow">SEU ESPAÇO PESSOAL</p>
          <h1 id="page-title">Tarefas</h1>
          <p className="page-description">Organize suas atividades nesse espaço de trabalho.</p>
        </div>
        {version && <span className="version-badge">v{version}</span>}
      </div>



      <TaskWorkspace
        onOpenAppearance={onOpenAppearance}
        view={taskView}
        onViewChange={onTaskViewChange}
      />
    </section>
  )
}
