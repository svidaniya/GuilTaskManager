import { useEffect, useId, useRef } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { Button } from './ui'
import { playUiSound } from './uiSounds'
import { useModalExitAnimation } from './useModalExitAnimation'
import { tr } from '../../../shared/i18n'

export function Modal({
  title,
  children,
  onClose,
  busy = false,
  className = '',
  descriptionId,
  attention = false,
  closable = true,
  actions
}: {
  title: string
  children: React.ReactNode
  onClose: () => void
  busy?: boolean
  className?: string
  descriptionId?: string
  attention?: boolean
  closable?: boolean
  /** Atalhos do cabeçalho, ao lado do botão de fechar. */
  actions?: React.ReactNode
}): React.JSX.Element {
  const ref = useRef<HTMLDivElement>(null)
  const backdropRef = useRef<HTMLDivElement>(null)
  useModalExitAnimation(backdropRef)
  const attentionSoundPlayed = useRef(false)
  const id = useId()
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    ref.current?.focus()
    return () => previous?.focus()
  }, [])
  useEffect(() => {
    if (!attention) {
      attentionSoundPlayed.current = false
      return
    }
    if (attentionSoundPlayed.current) return
    attentionSoundPlayed.current = true
    playUiSound('attention')
  }, [attention])
  return createPortal(
    <div
      className="profile-modal-backdrop"
      ref={backdropRef}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy && closable) onClose()
      }}
    >
      <div
        ref={ref}
        className={`profile-modal ${className}`}
        data-attention={attention ? 'true' : undefined}
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        aria-describedby={descriptionId}
        aria-busy={busy}
        tabIndex={-1}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && !busy) {
            e.stopPropagation()
            if (closable) onClose()
          }
          if (e.key !== 'Tab') return
          const items = Array.from(
            ref.current?.querySelectorAll<HTMLElement>(
              'button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), [tabindex="0"]'
            ) ?? []
          )
          const first = items[0],
            last = items[items.length - 1]
          if (!items.length) {
            e.preventDefault()
            return
          }
          if (
            e.shiftKey &&
            (document.activeElement === first || document.activeElement === ref.current)
          ) {
            e.preventDefault()
            last.focus()
          } else if (
            !e.shiftKey &&
            (document.activeElement === last || document.activeElement === ref.current)
          ) {
            e.preventDefault()
            first.focus()
          }
        }}
      >
        <div className="profile-modal-heading">
          <h2 id={id}>{title}</h2>
          <div className="profile-modal-heading-actions">
            {actions}
            {closable && (
              <Button
                data-sound="back"
                type="button"
                variant="ghost"
                iconOnly
                disabled={busy}
                aria-label={tr('modal.fechar')}
                onClick={onClose}
              >
                <X size={17} />
              </Button>
            )}
          </div>
        </div>
        {children}
      </div>
    </div>,
    document.body
  )
}
