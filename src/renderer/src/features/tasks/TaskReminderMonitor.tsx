import { data as apiData } from '../../api/data'
import { useEffect, useRef } from 'react'
import { getDueTaskReminders } from '../../../../shared/taskReminders'
import { notify } from '../../services/notifications'
import { usePreferences } from '../settings/preferencesContext'

export function TaskReminderMonitor(): null {
  const { preferences } = usePreferences()
  const lastCheckedAt = useRef<number | null>(null)
  const checking = useRef(false)

  useEffect(() => {
    let cancelled = false

    async function checkReminders(): Promise<void> {
      if (checking.current) return
      checking.current = true
      const checkedAt = Date.now()
      const fromTime = lastCheckedAt.current ?? checkedAt
      try {
        const [tasks, statuses] = await Promise.all([
          apiData.tasks.listForReminders(),
          apiData.statuses.list()
        ])
        if (cancelled) return
        const reminders = getDueTaskReminders(
          tasks,
          statuses,
          preferences.taskReminders,
          fromTime,
          checkedAt
        )
        lastCheckedAt.current = checkedAt
        await Promise.all(
          reminders.map(async (reminder) => {
            try {
              await notify({
                title: `${reminder.workspaceName} · ${reminder.title}`,
                description: reminder.description,
                sound: 'attention',
                target: {
                  section: 'home',
                  taskId: reminder.taskId,
                  workspaceId: reminder.workspaceId
                }
              })
            } catch (error) {
              console.error(`Falha ao notificar sobre a atividade ${reminder.taskId}:`, error)
            }
          })
        )
      } catch (error) {
        console.error('Falha ao verificar lembretes das atividades:', error)
      } finally {
        checking.current = false
      }
    }

    void checkReminders()
    const interval = window.setInterval(() => void checkReminders(), 10_000)
    return () => {
      cancelled = true
      window.clearInterval(interval)
    }
  }, [preferences.taskReminders])

  return null
}
