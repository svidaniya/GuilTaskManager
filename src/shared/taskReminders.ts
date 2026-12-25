import type { TaskStatusDefinition } from './task'
import type { TaskReminderOption, TaskReminderPreferences } from './preferences'
import { tr } from './i18n'

export interface ReminderTask {
  id: string
  workspaceId: string
  workspaceName: string
  title: string
  status: TaskStatusDefinition['name']
  startAt: string | null
  dueAt: string | null
  subtasks: ReminderTask[]
}

export interface DueTaskReminder {
  taskId: string
  workspaceId: string
  workspaceName: string
  title: string
  description: string
  scheduledAt: number
}

function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60)
  const remainingMinutes = minutes % 60
  const parts: string[] = []
  if (hours > 0)
    parts.push(`${hours} ${hours === 1 ? tr('ui.hora3') : tr('taskReminderSettings.horas')}`)
  if (remainingMinutes > 0)
    parts.push(
      `${remainingMinutes} ${remainingMinutes === 1 ? tr('taskReminderSettings.minuto') : tr('ui.minutos')}`
    )
  return parts.join(` ${tr('common.and')} `)
}

function flattenTasks(tasks: readonly ReminderTask[]): ReminderTask[] {
  return tasks.flatMap((task) => [task, ...flattenTasks(task.subtasks)])
}

function enabledIntervals(options: readonly TaskReminderOption[]): number[] {
  return options.filter((option) => option.enabled).map((option) => option.minutes)
}

export function getDueTaskReminders(
  tasks: readonly ReminderTask[],
  statuses: readonly TaskStatusDefinition[],
  preferences: TaskReminderPreferences,
  fromTime: number,
  toTime: number
): DueTaskReminder[] {
  const closedStatuses = new Set(
    statuses
      .filter((status) => status.isCompleted || status.isCancelled)
      .map((status) => status.name)
  )
  const reminders: DueTaskReminder[] = []
  const schedules = [
    { field: 'startAt', kind: 'start', intervals: enabledIntervals(preferences.start) },
    { field: 'dueAt', kind: 'due', intervals: enabledIntervals(preferences.due) }
  ] as const

  for (const task of flattenTasks(tasks)) {
    if (closedStatuses.has(task.status)) continue
    for (const schedule of schedules) {
      const date = task[schedule.field]
      if (!date) continue
      const eventTime = Date.parse(date)
      if (!Number.isFinite(eventTime)) continue
      const intervals = [0, ...schedule.intervals]
      for (const minutes of intervals) {
        const scheduledAt = eventTime - minutes * 60_000
        if (scheduledAt <= fromTime || scheduledAt > toTime) continue
        const title =
          schedule.kind === 'start'
            ? minutes === 0
              ? tr('taskReminders.atividadeMarcadaParaComecarAgora')
              : tr('taskReminders.inicioDaAtividadeEm', { v: formatDuration(minutes) })
            : minutes === 0
              ? tr('taskReminders.prazoDaAtividadeAtingido')
              : tr('taskReminders.prazoDaAtividadeVenceEm', { v: formatDuration(minutes) })
        reminders.push({
          taskId: task.id,
          workspaceId: task.workspaceId,
          workspaceName: task.workspaceName,
          title,
          description: task.title,
          scheduledAt
        })
      }
    }
  }
  return reminders.sort((a, b) => a.scheduledAt - b.scheduledAt)
}
