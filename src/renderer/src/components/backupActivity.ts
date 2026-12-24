/** Raised by backups made in the interface itself (the manual export). */
export const BACKUP_ACTIVITY_EVENT = 'guil:backup-activity'

export function notifyBackupActivity(): void {
  window.dispatchEvent(new Event(BACKUP_ACTIVITY_EVENT))
}
