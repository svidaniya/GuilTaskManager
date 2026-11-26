import { COMMON_TEXT } from '../config/texts'
import { useId } from 'react'
import { AlertTriangle } from 'lucide-react'
import { Button } from './ui'
import { Modal } from './Modal'

export function ConfirmationDialog({
  title,
  message,
  confirmLabel,
  destructive = true,
  onConfirm,
  onCancel
}: {
  title: string
  message: string
  confirmLabel: string
  destructive?: boolean
  onConfirm: () => void
  onCancel: () => void
}): React.JSX.Element {
  const messageId = useId()
  return (
    <Modal title={title} onClose={onCancel} descriptionId={messageId} attention={destructive}>
      <div className={`confirmation-dialog-body${destructive ? ' is-destructive' : ''}`}>
        <span className="confirmation-dialog-icon" aria-hidden="true">
          <AlertTriangle size={17} />
        </span>
        <p className="confirmation-dialog-message" id={messageId}>
          {message}
        </p>
      </div>
      <div className="confirmation-dialog-actions">
        <Button data-sound="back" type="button" variant="outline" onClick={onCancel}>
          {COMMON_TEXT.cancel}
        </Button>
        <Button
          type="button"
          variant={destructive ? 'destructive' : 'primary'}
          data-sound={destructive ? 'delete' : undefined}
          onClick={onConfirm}
        >
          {confirmLabel}
        </Button>
      </div>
    </Modal>
  )
}
