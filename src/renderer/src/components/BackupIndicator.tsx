import { useEffect, useState } from 'react'
import { Save } from 'lucide-react'
import { BACKUP_ACTIVITY_EVENT } from './backupActivity'
import { tr } from '../../../shared/i18n'

// Writing a backup usually takes under a second; keep the notice long enough to be seen.
const MIN_VISIBLE_MS = 4000

export function BackupIndicator(): React.JSX.Element | null {
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    let timer: number | undefined
    let shownAt = 0
    let running = false
    const hideLater = (): void => {
      window.clearTimeout(timer)
      const remaining = Math.max(0, MIN_VISIBLE_MS - (Date.now() - shownAt))
      timer = window.setTimeout(() => setVisible(false), remaining)
    }
    const show = (): void => {
      window.clearTimeout(timer)
      shownAt = Date.now()
      setVisible(true)
    }
    const unsubscribe = window.api.app.onBackupActivity((active) => {
      if (active) {
        running = true
        show()
      } else {
        running = false
        hideLater()
      }
    })
    const onManualBackup = (): void => {
      show()
      if (!running) hideLater()
    }
    window.addEventListener(BACKUP_ACTIVITY_EVENT, onManualBackup)
    return () => {
      window.clearTimeout(timer)
      unsubscribe()
      window.removeEventListener(BACKUP_ACTIVITY_EVENT, onManualBackup)
    }
  }, [])

  if (!visible) return null
  return (
    <span
      className="version-badge backup-indicator"
      role="status"
      title={tr('backupIndicator.fazendoBackup')}
    >
      <Save size={14} aria-hidden="true" />
      <span>{tr('backupIndicator.fazendoBackup')}</span>
    </span>
  )
}
