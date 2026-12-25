import { tr } from './i18n'
export type NotificationSound = 'none' | 'generic' | 'pomodoro' | 'attention'

export type NotificationTarget =
  | { section: 'home'; taskId?: string; workspaceId?: string }
  | { section: 'routines' | 'pomodoro' | 'appearance' | 'ai' }

export type NotificationOptions = {
  title: string
  description: string
  sound?: NotificationSound
  /** Absolute local file path, or a data:image URL. */
  icon?: string
  /** Destination to open when the notification is clicked. */
  target?: NotificationTarget
  /** Volume from 0 to 100; defaults to the app volume. */
  volume?: number
  soundOnly?: boolean
  /** Includes windows hidden in the system tray. */
  onlyWhenMinimized?: boolean
}

export function validateNotificationOptions(options: NotificationOptions): void {
  if (!options || typeof options.title !== 'string' || typeof options.description !== 'string')
    throw new Error(tr('notifications.conteudoDaNotificacaoInvalido'))
  if (
    options.sound !== undefined &&
    !['none', 'generic', 'pomodoro', 'attention'].includes(options.sound)
  )
    throw new Error(tr('notifications.somDeNotificacaoInvalido'))
  if (
    options.volume !== undefined &&
    (!Number.isFinite(options.volume) || options.volume < 0 || options.volume > 100)
  )
    throw new Error(tr('notifications.oVolumeDaNotificacaoDeve'))
  if (options.icon !== undefined && typeof options.icon !== 'string')
    throw new Error(tr('notifications.iconeDeNotificacaoInvalido'))
  for (const field of ['soundOnly', 'onlyWhenMinimized'] as const) {
    if (options[field] !== undefined && typeof options[field] !== 'boolean')
      throw new Error(tr('notifications.opcaoDeNotificacaoInvalida'))
  }
  if (options.target !== undefined) {
    const target = options.target
    if (
      !target ||
      !['home', 'routines', 'pomodoro', 'appearance', 'ai'].includes(target.section) ||
      ('taskId' in target &&
        (target.section !== 'home' ||
          typeof target.taskId !== 'string' ||
          !target.taskId.trim())) ||
      ('workspaceId' in target &&
        (target.section !== 'home' ||
          typeof target.workspaceId !== 'string' ||
          !target.workspaceId.trim()))
    )
      throw new Error(tr('notifications.destinoDaNotificacaoInvalido'))
  }
}
