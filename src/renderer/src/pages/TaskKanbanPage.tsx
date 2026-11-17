import { TaskWorkspace } from '../features/tasks/TaskWorkspace'

export function TaskKanbanPage({ onOpenAppearance }: { onOpenAppearance: () => void }): React.JSX.Element {
  return (
    <section className="page-section task-kanban-page" aria-labelledby="task-kanban-page-title">
      <div className="page-heading">
        <div>
          <p className="eyebrow">VISUALIZAÇÃO</p>
          <h1 id="task-kanban-page-title">Quadro Kanban</h1>
          <p className="page-description">Acompanhe suas tarefas por status e mova os cards entre colunas.</p>
        </div>
      </div>
      <TaskWorkspace onOpenAppearance={onOpenAppearance} view="kanban" />
    </section>
  )
}
