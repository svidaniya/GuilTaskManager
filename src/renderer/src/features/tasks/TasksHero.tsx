import type { Task, TaskStatusDefinition } from '../../../../shared/task'
import type { Profile } from '../../../../shared/profile'
import { ProfileAvatar } from '../profiles/ProfileAvatar'

const timeFormatter = new Intl.DateTimeFormat('pt-BR', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23'
})
const dateFormatter = new Intl.DateTimeFormat('pt-BR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long'
})

type TaskProgress = { completed: number; total: number }

function getGreeting(hour: number): string {
  if (hour < 12) return 'Bom dia'
  if (hour < 18) return 'Boa tarde'
  return 'Boa noite'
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

  for (const task of tasks) {
    if (!task.dueAt) continue
    const due = Date.parse(task.dueAt)
    if (!(due >= weekStart && due < weekEnd)) continue
    const status = statusesByName.get(task.status)
    if (status?.isCancelled) continue

    const completed = status?.isCompleted ?? Boolean(task.completedAt)
    week.total += 1
    if (completed) week.completed += 1
    if (due >= dayStart && due < dayEnd) {
      today.total += 1
      if (completed) today.completed += 1
    }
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
              <strong>{progress.completed}</strong> de {progress.total}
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
  isLoading
}: {
  profile: Profile
  tasks: Task[]
  statuses: TaskStatusDefinition[]
  now: number
  isLoading: boolean
}): React.JSX.Element {
  const date = new Date(now)
  const time = timeFormatter.format(date)
  const { today, week } = countTasks(tasks, statuses, date)

  return (
    <section className="tasks-hero" aria-label="Resumo de tarefas">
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
      <div className="tasks-hero-summaries" aria-label="Progresso por prazo" role="group">
        <ProgressSummary label="Hoje" progress={today} isLoading={isLoading} />
        <ProgressSummary label="Semana" progress={week} isLoading={isLoading} />
      </div>
    </section>
  )
}
