import type { Task, TaskStatusDefinition } from '../../../../shared/task'
import type { Profile } from '../../../../shared/profile'
import { ProfileAvatar } from '../profiles/ProfileAvatar'
import { language, tr } from '../../../../shared/i18n'

const timeFormatter = new Intl.DateTimeFormat(language(), {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23'
})
const dateFormatter = new Intl.DateTimeFormat(language(), {
  weekday: 'long',
  day: 'numeric',
  month: 'long'
})

type TaskProgress = { completed: number; total: number }

function getGreeting(hour: number): string {
  if (hour < 12) return tr('tasksHero.bomDia')
  if (hour < 18) return tr('tasksHero.boaTarde')
  return tr('tasksHero.boaNoite')
}

function countTasks(
  tasks: Task[],
  statuses: TaskStatusDefinition[],
  date: Date
): { today: TaskProgress; week: TaskProgress } {
  const year = date.getFullYear()
  const month = date.getMonth()
  const day = date.getDate()
  const daysSinceMonday = (date.getDay() + 6) % 7
  const dayStart = new Date(year, month, day).getTime()
  const dayEnd = new Date(year, month, day + 1).getTime()
  const weekStart = new Date(year, month, day - daysSinceMonday).getTime()
  const weekEnd = new Date(year, month, day - daysSinceMonday + 7).getTime()
  const statusesByName = new Map(statuses.map((status) => [status.name, status]))
  const today = { completed: 0, total: 0 }
  const week = { completed: 0, total: 0 }

  // Só entram tarefas com prazo. Pendente: vence no período ou já venceu. Concluída: vence no
  // período ou, se estava atrasada, foi concluída nele.
  function count(progress: TaskProgress, task: Task, start: number, end: number): void {
    const status = statusesByName.get(task.status)
    if (!task.dueAt || status?.isCancelled) return
    const completed = status?.isCompleted ?? Boolean(task.completedAt)
    const due = Date.parse(task.dueAt)
    const within = (time: number): boolean => time >= start && time < end
    const included = completed
      ? within(due) ||
        (due < start && Boolean(task.completedAt) && within(Date.parse(task.completedAt as string)))
      : due < end
    if (!included) return
    progress.total += 1
    if (completed) progress.completed += 1
  }

  for (const task of tasks) {
    count(today, task, dayStart, dayEnd)
    count(week, task, weekStart, weekEnd)
  }

  return { today, week }
}

function ProgressSummary({
  label,
  progress,
  isLoading
}: {
  label: string
  progress: TaskProgress
  isLoading: boolean
}): React.JSX.Element {
  return (
    <div className="tasks-hero-summary">
      <div className="tasks-hero-summary-label">
        <span>{label}</span>
        <span>
          {isLoading ? (
            '—'
          ) : (
            <>
              <strong>{progress.completed}</strong> {tr('blocks.de', { total: progress.total })}
            </>
          )}
        </span>
      </div>
      <progress
        className="tasks-hero-progress"
        value={progress.completed}
        max={Math.max(progress.total, 1)}
        aria-hidden="true"
      />
    </div>
  )
}

export function TasksHero({
  profile,
  tasks,
  statuses,
  now,
  isLoading,
  overdueOnly,
  onToggleOverdue
}: {
  profile: Profile
  tasks: Task[]
  statuses: TaskStatusDefinition[]
  now: number
  isLoading: boolean
  overdueOnly: boolean
  onToggleOverdue: () => void
}): React.JSX.Element {
  const date = new Date(now)
  const time = timeFormatter.format(date)
  const { today, week } = countTasks(tasks, statuses, date)
  const closed = new Set(
    statuses.filter((status) => status.isCompleted || status.isCancelled).map(({ name }) => name)
  )
  const overdue = isLoading
    ? 0
    : tasks.filter((task) => task.dueAt && Date.parse(task.dueAt) < now && !closed.has(task.status))
        .length

  return (
    <section className="tasks-hero" aria-label={tr('tasksHero.resumoDeTarefas')}>
      <div className="tasks-hero-clock">
        <span className="tasks-hero-avatar" aria-hidden="true">
          <ProfileAvatar profile={profile} />
        </span>
        <div className="tasks-hero-clock-copy">
          <p className="tasks-hero-greeting">
            {getGreeting(date.getHours())}, {profile.name}
          </p>
          <time className="tasks-hero-time" dateTime={time}>
            {time}
          </time>
          <p className="tasks-hero-date">{dateFormatter.format(date)}</p>
        </div>
      </div>
      <div
        className={`tasks-hero-summaries${overdue ? ' has-overdue' : ''}`}
        aria-label={tr('tasksHero.progressoPorPrazo')}
        role="group"
      >
        <ProgressSummary label={tr('ganttBoard.hoje')} progress={today} isLoading={isLoading} />
        <ProgressSummary label={tr('tasksHero.semana')} progress={week} isLoading={isLoading} />
        {overdue > 0 && (
          <button
            type="button"
            className="tasks-hero-summary tasks-hero-overdue"
            aria-pressed={overdueOnly}
            title={
              overdueOnly
                ? tr('tasksHero.mostrarTodasAsTarefas')
                : tr('tasksHero.mostrarSoAsVencidas')
            }
            onClick={onToggleOverdue}
          >
            <span className="tasks-hero-summary-label">
              <span>{tr('tasksHero.vencidas')}</span>
              <span>
                <strong>{overdue}</strong>
              </span>
            </span>
            <progress className="tasks-hero-progress" value={1} max={1} aria-hidden="true" />
          </button>
        )}
      </div>
    </section>
  )
}
