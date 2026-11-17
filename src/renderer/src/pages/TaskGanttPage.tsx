import { TaskWorkspace } from '../features/tasks/TaskWorkspace'

export function TaskGanttPage({
  onOpenAppearance
}: {
  onOpenAppearance: () => void
}): React.JSX.Element {
  return (
    <section className="page-section task-gantt-page" aria-labelledby="task-gantt-page-title">
      <div className="page-heading">
        <div>
          <p className="eyebrow">VISUALIZAÇÃO</p>
          <h1 id="task-gantt-page-title">Cronograma Gantt</h1>
          <p className="page-description">
            Clique em uma barra para ajustar as datas; altere o status ao lado do nome da tarefa.
          </p>
        </div>
      </div>
      <TaskWorkspace onOpenAppearance={onOpenAppearance} view="gantt" />
    </section>
  )
}
