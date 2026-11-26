import { TaskWorkspace } from '../features/tasks/TaskWorkspace'
import { TasksHero } from '../features/tasks/TasksHero'
import type { Profile } from '../../../shared/profile'

export function HomePage({
  notificationTaskId,
  onNotificationTaskOpened,
  profile,
  onOpenAppearance,
  taskView,
  onTaskViewChange
}: {
  notificationTaskId?: string | null
  onNotificationTaskOpened?: () => void
  profile: Profile
  onOpenAppearance: () => void
  taskView: 'list' | 'table' | 'kanban' | 'gantt'
  onTaskViewChange: (view: 'list' | 'table' | 'kanban' | 'gantt') => void
}): React.JSX.Element {
  return (
    <section className="page-section" aria-label="Tarefas">
      <TaskWorkspace
        notificationTaskId={notificationTaskId}
        onNotificationTaskOpened={onNotificationTaskOpened}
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
