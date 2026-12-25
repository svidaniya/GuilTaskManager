import { displayName } from '../../../../shared/i18n'
import { useRef, useState } from 'react'
import { Check } from 'lucide-react'
import type { TaskStatus, TaskStatusDefinition } from '../../../../shared/task'
import { AdaptivePopover } from '../../components/ui'

export function StatusPicker({
  status,
  statuses,
  onChange
}: {
  status: TaskStatus
  statuses: TaskStatusDefinition[]
  onChange: (status: TaskStatus) => void
}): React.JSX.Element {
  const pickerRef = useRef<HTMLDetailsElement>(null)
  const triggerRef = useRef<HTMLElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const definition = statuses.find((item) => item.name === status)
  const colorStyle = {
    '--status-color': definition?.color ?? 'var(--status-neutral)'
  } as React.CSSProperties

  return (
    <details
      ref={pickerRef}
      className="status-picker"
      onToggle={() => setOpen(pickerRef.current?.open ?? false)}
    >
      <summary
        ref={triggerRef}
        className={`status-dot-trigger${definition?.isCancelled ? ' status-cancelled' : ''}`}
        style={colorStyle}
        aria-label={`Status: ${status}`}
        title={`Status: ${status}`}
      >
        <i />
      </summary>
      {open && (
        <AdaptivePopover
          anchorRef={triggerRef}
          containerRef={menuRef}
          onDismiss={() => {
            setOpen(false)
            pickerRef.current?.removeAttribute('open')
          }}
        >
          <div className="status-menu" role="menu">
            {statuses.map((item) => (
              <button
                key={item.name}
                className={`status-menu-item${status === item.name ? ' selected' : ''}${item.isCancelled ? ' status-cancelled' : ''}`}
                type="button"
                role="menuitemradio"
                aria-checked={status === item.name}
                style={{ '--status-color': item.color } as React.CSSProperties}
                onClick={() => {
                  onChange(item.name)
                  setOpen(false)
                  pickerRef.current?.removeAttribute('open')
                }}
              >
                <i />
                <span>{displayName(item.name)}</span>
                {status === item.name && <Check size={14} />}
              </button>
            ))}
          </div>
        </AdaptivePopover>
      )}
    </details>
  )
}
