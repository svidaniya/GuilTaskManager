import { useEffect, useRef } from 'react'
import { ArrowLeftRight, ArrowRight, Minus, Repeat, Trash2 } from 'lucide-react'
import type { BoardLink } from '../../../../shared/board'
import { tr } from '../../../../shared/i18n'

/** Estilo de uma ligação: traço, pontas de seta, sentido e exclusão. */
export function LinkMenu({
  link,
  position,
  onChange,
  onRemove,
  onClose
}: {
  link: BoardLink | undefined
  position: { x: number; y: number }
  onChange: (link: BoardLink) => void
  onRemove: () => void
  onClose: () => void
}): React.JSX.Element | null {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const dismiss = (event: PointerEvent): void => {
      if (!ref.current?.contains(event.target as Node)) onClose()
    }
    document.addEventListener('pointerdown', dismiss, true)
    return () => document.removeEventListener('pointerdown', dismiss, true)
  }, [onClose])

  if (!link) return null

  function setArrow(arrow: BoardLink['arrow']): void {
    const next: BoardLink = { ...link!, arrow }
    if (!arrow) delete next.arrow
    onChange(next)
  }

  function reverse(): void {
    const { fromSide, toSide, from, to, ...rest } = link!
    onChange({
      ...rest,
      from: to,
      to: from,
      ...(toSide && { fromSide: toSide }),
      ...(fromSide && { toSide: fromSide })
    })
  }

  return (
    <div
      ref={ref}
      className="board-link-menu"
      role="toolbar"
      aria-label={tr('linkMenu.estiloDaLigacao')}
      style={{ left: position.x, top: position.y }}
      onPointerDown={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
    >
      <button
        type="button"
        title={tr('linkMenu.linhaContinua')}
        aria-pressed={!link.dashed}
        onClick={() => onChange({ ...link, dashed: false })}
      >
        <Minus size={16} />
      </button>
      <button
        type="button"
        title={tr('linkMenu.linhaTracejada')}
        aria-pressed={Boolean(link.dashed)}
        onClick={() => onChange({ ...link, dashed: true })}
      >
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M1 8h14" stroke="currentColor" strokeWidth="1.8" strokeDasharray="3 3" />
        </svg>
      </button>
      <hr />
      <button
        type="button"
        title={tr('linkMenu.semSeta')}
        aria-pressed={!link.arrow}
        onClick={() => setArrow(undefined)}
      >
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M2 8h12" stroke="currentColor" strokeWidth="1.8" />
          <circle cx="2.5" cy="8" r="1.8" fill="currentColor" />
          <circle cx="13.5" cy="8" r="1.8" fill="currentColor" />
        </svg>
      </button>
      <button
        type="button"
        title={tr('linkMenu.seta')}
        aria-pressed={link.arrow === 'end'}
        onClick={() => setArrow('end')}
      >
        <ArrowRight size={16} />
      </button>
      <button
        type="button"
        title={tr('linkMenu.setaNosDoisLados')}
        aria-pressed={link.arrow === 'both'}
        onClick={() => setArrow('both')}
      >
        <ArrowLeftRight size={16} />
      </button>
      <button type="button" title={tr('linkMenu.inverterSentido')} onClick={reverse}>
        <Repeat size={15} />
      </button>
      <hr />
      <button
        type="button"
        title={tr('linkMenu.removerLigacao')}
        data-sound="delete"
        onClick={onRemove}
      >
        <Trash2 size={15} />
      </button>
    </div>
  )
}
