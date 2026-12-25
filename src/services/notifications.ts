import type { NotificationOptions } from '../shared/notifications'
import { validateNotificationOptions } from '../shared/notifications'
import { tr } from '../shared/i18n'

export type { NotificationOptions, NotificationSound } from '../shared/notifications'

let sender: ((options: NotificationOptions) => void) | undefined

export function setNotificationSender(callback: (options: NotificationOptions) => void): void {
  sender = callback
}

// Resolves after forwarding to the renderer, which displays the notification and plays its sound.
export async function notify(options: NotificationOptions): Promise<void> {
  validateNotificationOptions(options)
  if (!sender) throw new Error(tr('notifications.oEnvioDeNotificacoesNao'))
  sender(options)
}
