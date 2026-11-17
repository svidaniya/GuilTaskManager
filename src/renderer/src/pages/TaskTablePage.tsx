import { TaskWorkspace } from '../features/tasks/TaskWorkspace'

export function TaskTablePage({ onOpenAppearance }: { onOpenAppearance: () => void }): React.JSX.Element {
  return (
    <section className="page-section task-table-page" aria-labelledby="task-table-page-title">
      <div className="page-heading">
        <div>
          <p className="eyebrow">VISUALIZAÇÃO</p>
          <h1 id="task-table-page-title">Tabela de tarefas</h1>
          <p className="page-description">Consulte e organize suas tarefas por colunas.</p>
        </div>
      </div>
      <TaskWorkspace onOpenAppearance={onOpenAppearance} view="table" />
    </section>
  )
}
