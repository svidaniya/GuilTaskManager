import { useEffect, useState } from 'react'
import { Check, X } from 'lucide-react'
import { AppToast } from './AppToast'
import { clearReloadNotice, readReloadNotice } from './pendingNotice'
import { Button } from './ui'
import { tr } from '../../../shared/i18n'

/** Result of an operation that reloaded the app, shown once it is back. */
export function ReloadNotice(): React.JSX.Element | null {
  const [message, setMessage] = useState(readReloadNotice)

  useEffect(() => {
    clearReloadNotice()
  }, [])

  if (!message) return null
  return (
    <AppToast className="sync-copy-toast" autoCloseSeconds={8} onClose={() => setMessage(null)}>
      <Check size={17} aria-hidden="true" />
      <span>{message}</span>
      <Button
        type="button"
        variant="ghost"
        iconOnly
        aria-label={tr('reloadNotice.fecharAviso')}
        onClick={() => setMessage(null)}
      >
        <X size={15} />
      </Button>
    </AppToast>
  )
}
