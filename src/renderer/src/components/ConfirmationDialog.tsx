import { COMMON_TEXT } from '../config/texts'
import { useId } from 'react'
import { AlertTriangle } from 'lucide-react'
import { Button } from './ui'
import { Modal } from './Modal'
import { tr } from '../../../shared/i18n'

export function ConfirmationDialog({
  title,
  message,
  confirmLabel,
  cancelLabel,
  busy = false,
  busyLabel = tr('confirmationDialog.processando'),
  destructive = true,
  onConfirm,
  onCancel,
  children
}: {
  title: string
  message: string
  confirmLabel: string
  cancelLabel?: string
  busy?: boolean
  busyLabel?: string
  destructive?: boolean
  onConfirm: () => void
  onCancel: () => void
  children?: React.ReactNode
}): React.JSX.Element {
  const messageId = useId()
  return (
    <Modal
      title={title}
      onClose={onCancel}
      descriptionId={messageId}
      attention={destructive}
      busy={busy}
      closable={!busy}
    >
      <div className={`confirmation-dialog-body${destructive ? ' is-destructive' : ''}`}>
        <span className="confirmation-dialog-icon" aria-hidden="true">
          <AlertTriangle size={17} />
        </span>
        <p className="confirmation-dialog-message" id={messageId}>
          {message}
        </p>
      </div>
      {children}
      <div className="confirmation-dialog-actions">
        <Button
          data-sound="back"
          type="button"
          variant="outline"
          disabled={busy}
          onClick={onCancel}
        >
          {cancelLabel ?? COMMON_TEXT.cancel}
        </Button>
        <Button
          type="button"
          variant={destructive ? 'destructive' : 'primary'}
          data-sound={destructive ? 'delete' : undefined}
          disabled={busy}
          aria-busy={busy}
          onClick={onConfirm}
        >
          {busy ? busyLabel : confirmLabel}
        </Button>
      </div>
    </Modal>
  )
}
