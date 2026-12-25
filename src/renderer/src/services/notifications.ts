import { AUDIO_PATHS } from '../config/audio'
import { getUiSoundsVolume } from '../components/uiSounds'
import type { NotificationOptions } from '../../../shared/notifications'
import { validateNotificationOptions } from '../../../shared/notifications'
import { tr } from '../../../shared/i18n'
export type { NotificationOptions, NotificationSound } from '../../../shared/notifications'

const soundPaths = AUDIO_PATHS.notifications

export async function notify(options: NotificationOptions): Promise<void> {
  validateNotificationOptions(options)
  const { sound = 'generic', volume, soundOnly, onlyWhenMinimized } = options
  if (onlyWhenMinimized && !(await window.api.notifications.isMinimized())) return

  const operations: { label: string; promise: Promise<void> }[] = []
  if (!soundOnly)
    operations.push({
      label: tr('notifications.notificacao'),
      promise: window.api.notifications.show(options)
    })
  if (sound !== 'none') {
    const soundPath = soundPaths[sound]
    const audio = new Audio(new URL(soundPath, document.baseURI).toString())
    audio.volume = volume === undefined ? getUiSoundsVolume() : volume / 100
    operations.push({
      label: tr('notifications.somEm', { soundPath }),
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
  if (failures.length)
    throw new Error(
      tr('notifications.naoFoiPossivelEmitir', { v: failures.join(` ${tr('common.and')} `) })
    )
}
