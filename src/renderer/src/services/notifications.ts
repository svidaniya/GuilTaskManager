export type NotificationSound = 'none' | 'generic' | 'pomodoro'

export type NotificationOptions = {
  title: string
  description: string
  sound?: NotificationSound
}

const soundPaths: Record<Exclude<NotificationSound, 'none'>, string> = {
  generic: 'sounds/notifications/GENERIC-NOTIFICATION.wav',
  pomodoro: 'sounds/notifications/POMODORO-COMPLETE.wav'
}

export async function notify({
  title,
  description,
  sound = 'generic'
}: NotificationOptions): Promise<void> {
  if (sound !== 'none' && sound !== 'generic' && sound !== 'pomodoro')
    throw new Error('Som de notificação inválido.')

  const operations: { label: string; promise: Promise<void> }[] = [
    { label: 'notificação', promise: window.api.notifications.show(title, description) }
  ]
  if (sound !== 'none') {
    const soundPath = soundPaths[sound]
    operations.push({
      label: `som em ${soundPath}`,
      promise: new Audio(new URL(soundPath, document.baseURI).toString()).play()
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
