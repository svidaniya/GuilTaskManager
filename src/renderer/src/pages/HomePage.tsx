import { TaskWorkspace } from '../features/tasks/TaskWorkspace'
import { TasksHero } from '../features/tasks/TasksHero'
import type { Profile } from '../../../shared/profile'
import { tr } from '../../../shared/i18n'

export function HomePage({
  notificationTaskId,
  notificationWorkspaceId,
  onNotificationTaskOpened,
  profile,
  onOpenAppearance,
  taskView,
  onTaskViewChange
}: {
  notificationTaskId?: string | null
  notificationWorkspaceId?: string | null
  onNotificationTaskOpened?: () => void
  profile: Profile
  onOpenAppearance: () => void
  taskView: 'list' | 'table' | 'kanban' | 'gantt'
  onTaskViewChange: (view: 'list' | 'table' | 'kanban' | 'gantt') => void
}): React.JSX.Element {
  return (
    <section className="page-section" aria-label={tr('homePage.tarefas')}>
      <TaskWorkspace
        notificationTaskId={notificationTaskId}
        notificationWorkspaceId={notificationWorkspaceId}
        onNotificationTaskOpened={onNotificationTaskOpened}
        onOpenAppearance={onOpenAppearance}
        view={taskView}
        onViewChange={onTaskViewChange}
        renderHeader={({
          tasks,
          statuses,
          currentTime,
          isLoading,
          overdueOnly,
          onToggleOverdue
        }) => (
          <>
            <TasksHero
              overdueOnly={overdueOnly}
              onToggleOverdue={onToggleOverdue}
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
