import { TaskWorkspace } from '../features/tasks/TaskWorkspace'
import { TasksHero } from '../features/tasks/TasksHero'
import type { Profile } from '../../../shared/profile'

export function HomePage({
  profile,
  onOpenAppearance,
  taskView,
  onTaskViewChange
}: {
  profile: Profile
  onOpenAppearance: () => void
  taskView: 'list' | 'table' | 'kanban' | 'gantt'
  onTaskViewChange: (view: 'list' | 'table' | 'kanban' | 'gantt') => void
}): React.JSX.Element {
  return (
    <section className="page-section" aria-label="Tarefas">
      <TaskWorkspace
        onOpenAppearance={onOpenAppearance}
        view={taskView}
        onViewChange={onTaskViewChange}
        renderHeader={({ tasks, statuses, currentTime, isLoading }) => (
          <>
            <TasksHero
              profile={profile}
              tasks={tasks}
              statuses={statuses}
              now={currentTime}
              isLoading={isLoading}
            />
          </>
        )}
      />
    </section>
  )
}
