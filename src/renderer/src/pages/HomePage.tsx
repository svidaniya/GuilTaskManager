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
          <p className="page-description">Organize suas atividades em um só lugar.</p>
        </div>
        {version && <span className="version-badge">v{version}</span>}
      </div>

      <div className="welcome-panel">
        <div className="welcome-illustration" aria-hidden="true">
          <div className="illustration-orbit orbit-one" />
          <div className="illustration-orbit orbit-two" />
          <div className="illustration-core">
            <Layers3 size={25} strokeWidth={1.6} />
          </div>
          <span className="illustration-dot dot-one" />
          <span className="illustration-dot dot-two" />
          <span className="illustration-dot dot-three" />
        </div>
        <div className="welcome-copy">
          <span className="welcome-kicker">BEM-VINDO AO GUIL</span>
          <h2>Seu espaço, no seu ritmo.</h2>
          <p>Cadastre suas atividades, atualize o status e acompanhe o que precisa ser feito.</p>
          <button className="text-action" type="button" onClick={onOpenAppearance}>
            Personalizar aparência <ArrowUpRight size={15} />
          </button>
        </div>
        <div className="welcome-decoration" aria-hidden="true" />
      </div>

      <TaskWorkspace
        onOpenAppearance={onOpenAppearance}
        view={taskView}
        onViewChange={onTaskViewChange}
      />
    </section>
  )
}
