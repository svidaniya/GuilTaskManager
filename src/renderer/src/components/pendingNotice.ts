const RELOAD_NOTICE_KEY = 'guil:reload-notice'

export function reloadWithNotice(message: string): void {
  window.sessionStorage.setItem(RELOAD_NOTICE_KEY, message)
  window.location.reload()
}

export function readReloadNotice(): string | null {
  return window.sessionStorage.getItem(RELOAD_NOTICE_KEY)
}

export function clearReloadNotice(): void {
  window.sessionStorage.removeItem(RELOAD_NOTICE_KEY)
}
