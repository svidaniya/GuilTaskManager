import { getUiSoundsVolume } from '../components/uiSounds'
import type { NotificationOptions, NotificationSound } from '../../../shared/notifications'
import { validateNotificationOptions } from '../../../shared/notifications'
export type { NotificationOptions, NotificationSound } from '../../../shared/notifications'

const soundPaths: Record<Exclude<NotificationSound, 'none'>, string> = {
  generic: 'sounds/notifications/GENERIC-NOTIFICATION.wav',
  pomodoro: 'sounds/notifications/POMODORO-COMPLETE.wav',
  attention: 'sounds/ui/ATENTION-SOUND.mp3'
}

export async function notify(options: NotificationOptions): Promise<void> {
  validateNotificationOptions(options)
  const { sound = 'generic', volume, soundOnly, onlyWhenMinimized } = options
  if (onlyWhenMinimized && !(await window.api.notifications.isMinimized())) return

  const operations: { label: string; promise: Promise<void> }[] = []
  if (!soundOnly)
    operations.push({ label: 'notificação', promise: window.api.notifications.show(options) })
  if (sound !== 'none') {
    const soundPath = soundPaths[sound]
    const audio = new Audio(new URL(soundPath, document.baseURI).toString())
    audio.volume = volume === undefined ? getUiSoundsVolume() : volume / 100
    operations.push({
      label: `som em ${soundPath}`,
      promise: audio.play()
    })
  }

  const results = await Promise.allSettled(operations.map(({ promise }) => promise))
  const failures = results.flatMap((result, index) =>
    result.status === 'rejected'
      ? [
          `${operations[index].label}: ${result.reason instanceof Error ? result.reason.message : String(result.reason)}`
        ]
      : []
  )
  if (failures.length) throw new Error(`Não foi possível emitir ${failures.join(' e ')}.`)
}
