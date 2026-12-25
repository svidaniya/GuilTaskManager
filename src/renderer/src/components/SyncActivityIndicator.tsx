import { useEffect, useState } from 'react'
import { CloudUpload } from 'lucide-react'
import { tr } from '../../../shared/i18n'

// O envio costuma ser rápido; o aviso fica tempo suficiente para ser visto.
const MIN_VISIBLE_MS = 3000

export function SyncActivityIndicator(): React.JSX.Element | null {
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    let timer: number | undefined
    let shownAt = 0
    const unsubscribe = window.api.app.onSyncActivity((active) => {
      window.clearTimeout(timer)
      if (active) {
        shownAt = Date.now()
        setVisible(true)
      } else {
        const remaining = Math.max(0, MIN_VISIBLE_MS - (Date.now() - shownAt))
        timer = window.setTimeout(() => setVisible(false), remaining)
      }
    })
    return () => {
      window.clearTimeout(timer)
      unsubscribe()
    }
  }, [])

  if (!visible) return null
  return (
    <span
      className="version-badge backup-indicator"
      role="status"
      title={tr('syncActivityIndicator.enviandoDados')}
    >
      <CloudUpload size={14} aria-hidden="true" />
      <span>{tr('syncActivityIndicator.enviando')}</span>
    </span>
  )
}
