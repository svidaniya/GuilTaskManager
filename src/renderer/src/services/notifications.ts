import { getUiSoundsVolume } from '../components/uiSounds'

export type NotificationSound = 'none' | 'generic' | 'pomodoro' | 'attention'

export type NotificationOptions = {
  title: string
  description: string
  sound?: NotificationSound
}

const soundPaths: Record<Exclude<NotificationSound, 'none'>, string> = {
  generic: 'sounds/notifications/GENERIC-NOTIFICATION.wav',
  pomodoro: 'sounds/notifications/POMODORO-COMPLETE.wav',
  attention: 'sounds/ui/ATENTION-SOUND.wav'
}

export async function notify({
  title,
  description,
  sound = 'generic'
}: NotificationOptions): Promise<void> {
  if (sound !== 'none' && sound !== 'generic' && sound !== 'pomodoro' && sound !== 'attention')
    throw new Error('Som de notificação inválido.')

  const operations: { label: string; promise: Promise<void> }[] = [
    { label: 'notificação', promise: window.api.notifications.show(title, description) }
  ]
  if (sound !== 'none') {
    const soundPath = soundPaths[sound]
    const audio = new Audio(new URL(soundPath, document.baseURI).toString())
    audio.volume = getUiSoundsVolume()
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
