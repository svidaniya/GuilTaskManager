import { DEFAULT_SCHEDULE_TIME } from '../../../shared/config'
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Minus,
  Plus,
  Search,
  X
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { CSSProperties, InputHTMLAttributes, TextareaHTMLAttributes } from 'react'
import type { Tag } from '../../../shared/task'
import { COLOR_PICKER_COLORS, MAX_TAGS_PER_TASK, isLimitReached } from '../../../shared/config'
import { language, tr } from '../../../shared/i18n'

export function AdaptivePopover({
  anchorRef,
  children,
  className = '',
  matchAnchorWidth = false,
  placement = 'auto',
  onDismiss,
  containerRef
}: {
  anchorRef: { current: HTMLElement | null }
  children: React.ReactNode
  className?: string
  matchAnchorWidth?: boolean
  placement?: 'auto' | 'above' | 'below'
  onDismiss?: () => void
  containerRef?: { current: HTMLDivElement | null }
}): React.JSX.Element {
  const popoverRef = useRef<HTMLDivElement>(null)
  const [style, setStyle] = useState<React.CSSProperties>({
    position: 'fixed',
    left: 0,
    top: 0,
    visibility: 'hidden'
  })
  useLayoutEffect(() => {
    const update = (): void => {
      const anchor = anchorRef.current
      const popover = popoverRef.current
      if (!anchor || !popover) return
      const rect = anchor.getBoundingClientRect()
      const size = popover.getBoundingClientRect()
      const width = matchAnchorWidth ? rect.width : size.width
      const height = Math.min(size.height, window.innerHeight - 16)
      const below = window.innerHeight - rect.bottom - 8
      const above = rect.top - 8
      const placeAbove =
        placement === 'above' || (placement === 'auto' && below < height && above > below)
      const available = placeAbove ? above : window.innerHeight - rect.bottom - 8
      const top = placeAbove ? rect.top - height - 6 : rect.bottom + 6
      setStyle({
        position: 'fixed',
        left: Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)),
        top: Math.max(8, Math.min(top, window.innerHeight - height - 8)),
        width: matchAnchorWidth ? rect.width : undefined,
        maxWidth: window.innerWidth - 16,
        maxHeight: Math.max(24, available),
        overflowY: 'auto',
        visibility: 'visible'
      })
    }
    update()
    window.addEventListener('resize', update)
    window.addEventListener('scroll', update, true)
    const observer = new ResizeObserver(update)
    if (popoverRef.current) observer.observe(popoverRef.current)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', update)
      window.removeEventListener('scroll', update, true)
    }
  }, [anchorRef, matchAnchorWidth, placement])
  useEffect(() => {
    if (!onDismiss) return
    const dismissOutside = (event: PointerEvent): void => {
      const target = event.target
      const nestedPopover =
        target instanceof Element ? target.closest('.ui-adaptive-popover') : null
      if (
        target instanceof Node &&
        !popoverRef.current?.contains(target) &&
        !anchorRef.current?.contains(target) &&
        !nestedPopover
      )
        onDismiss()
    }
    const dismissEscape = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      const popovers = document.querySelectorAll('.ui-adaptive-popover')
      if (popovers.item(popovers.length - 1) === popoverRef.current) onDismiss()
    }
    document.addEventListener('pointerdown', dismissOutside)
    document.addEventListener('keydown', dismissEscape)
    return () => {
      document.removeEventListener('pointerdown', dismissOutside)
      document.removeEventListener('keydown', dismissEscape)
    }
  }, [anchorRef, onDismiss])
  return createPortal(
    <div
      ref={(node) => {
        popoverRef.current = node
        if (containerRef) containerRef.current = node
      }}
      className={`ui-adaptive-popover ${className}`}
      style={style}
    >
      {children}
    </div>,
    document.body
  )
}

export function ContentSection({
  title,
  children,
  className = '',
  collapsible = false,
  defaultCollapsed = false
}: {
  title: string
  children: React.ReactNode
  className?: string
  collapsible?: boolean
  defaultCollapsed?: boolean
}): React.JSX.Element {
  const titleId = useId()
  const contentId = useId()
  const [collapsed, setCollapsed] = useState(collapsible && defaultCollapsed)
  const [isAnimating, setIsAnimating] = useState(false)
  return (
    <section
      className={`content-section ${className}${collapsible && collapsed ? ' is-collapsed' : ''}`}
      aria-labelledby={titleId}
    >
      {collapsible ? (
        <button
          className="content-section-toggle"
          type="button"
          aria-expanded={!collapsed}
          aria-controls={contentId}
          onClick={() => {
            setIsAnimating(true)
            setCollapsed((current) => !current)
          }}
        >
          <span className="content-section-title" id={titleId} role="heading" aria-level={2}>
            {title}
          </span>
          <ChevronDown className="content-section-chevron" size={14} aria-hidden="true" />
        </button>
      ) : (
        <h2 className="content-section-title" id={titleId}>
          {title}
        </h2>
      )}
      <div
        className={`content-section-panel${collapsible && collapsed ? ' collapsed' : ''}${isAnimating ? ' animating' : ''}`}
        id={contentId}
        aria-hidden={collapsible && collapsed}
        inert={collapsible && collapsed}
        onTransitionEnd={(event) => {
          if (event.target === event.currentTarget && event.propertyName === 'grid-template-rows') {
            setIsAnimating(false)
          }
        }}
      >
        <div className="content-section-content">{children}</div>
      </div>
    </section>
  )
}

export function Button({
  variant = 'secondary',
  className = '',
  iconOnly = false,
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'destructive'
  iconOnly?: boolean
}): React.JSX.Element {
  return (
    <button
      className={`ui-button ui-button-${variant}${iconOnly ? ' ui-button-icon-only' : ''} ${className}`}
      {...props}
    >
      {children}
    </button>
  )
}

export function StatusPill({
  tone = 'neutral',
  children
}: {
  tone?: 'neutral' | 'success' | 'warning' | 'danger'
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <span className={`ui-status-pill ui-status-pill-${tone}`} role="status">
      {children}
    </span>
  )
}

export function IconPicker({
  label,
  value,
  options,
  onChange
}: {
  label: string
  value: string
  options: { value: string; label: string; icon: LucideIcon }[]
  onChange: (value: string) => void
}): React.JSX.Element {
  return (
    <fieldset className="ui-icon-picker">
      <legend>{label}</legend>
      <div className="ui-icon-picker-options">
        {options.map(({ value: optionValue, label: optionLabel, icon: Icon }) => (
          <button
            key={optionValue}
            type="button"
            className="ui-icon-picker-option"
            aria-label={optionLabel}
            aria-pressed={value === optionValue}
            title={optionLabel}
            onClick={() => onChange(optionValue)}
          >
            <Icon size={18} aria-hidden="true" />
          </button>
        ))}
      </div>
    </fieldset>
  )
}

export function Checkbox({
  checked,
  onChange,
  children,
  disabled = false
}: {
  checked: boolean
  onChange: (checked: boolean) => void
  children: React.ReactNode
  disabled?: boolean
}): React.JSX.Element {
  return (
    <button
      className="ui-checkbox"
      type="button"
      role="checkbox"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
    >
      <span className={`ui-checkbox-indicator${checked ? ' checked' : ''}`} aria-hidden="true">
        {checked && <Check size={12} />}
      </span>
      <span>{children}</span>
    </button>
  )
}

export function Switch({
  checked,
  onChange,
  children,
  disabled = false
}: {
  checked: boolean
  onChange: (checked: boolean) => void
  children: React.ReactNode
  disabled?: boolean
}): React.JSX.Element {
  return (
    <button
      className="ui-switch"
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
    >
      <span className="ui-switch-track" aria-hidden="true">
        <span />
      </span>
      <span>{children}</span>
    </button>
  )
}

export function Input(props: InputHTMLAttributes<HTMLInputElement>): React.JSX.Element {
  return <input {...props} className={`ui-input ${props.className ?? ''}`} />
}

export function NumberInput({
  value,
  min,
  max,
  label,
  onChange,
  disabled = false
}: {
  value: number
  min: number
  max: number
  label: string
  onChange: (value: number) => void
  disabled?: boolean
}): React.JSX.Element {
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (inputRef.current && document.activeElement !== inputRef.current)
      inputRef.current.value = String(value)
  }, [value])

  function commitDraft(input: HTMLInputElement): void {
    const raw = input.value
    const parsed = Number(raw)
    if (!raw.trim() || !Number.isFinite(parsed)) {
      input.value = String(value)
      return
    }

    const next = Math.min(max, Math.max(min, Math.trunc(parsed)))
    input.value = String(next)
    if (next !== value) onChange(next)
  }

  function stepValue(amount: number): void {
    const current = Number(inputRef.current?.value || value)
    const next = Math.min(max, Math.max(min, current + amount))
    if (inputRef.current) inputRef.current.value = String(next)
    if (next !== value) onChange(next)
  }

  return (
    <div className="ui-number-input">
      <button
        className="ui-number-input-button"
        type="button"
        aria-label={tr('ui.diminuir', { label })}
        disabled={disabled || value <= min}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => stepValue(-1)}
      >
        <Minus size={13} />
      </button>
      <input
        className="ui-number-input-field"
        type="number"
        aria-label={label}
        min={min}
        max={max}
        step={1}
        defaultValue={value}
        ref={inputRef}
        disabled={disabled}
        onBlur={(event) => commitDraft(event.currentTarget)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            commitDraft(event.currentTarget)
            event.currentTarget.blur()
          }
        }}
      />
      <button
        className="ui-number-input-button"
        type="button"
        aria-label={tr('ui.aumentar', { label })}
        disabled={disabled || value >= max}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => stepValue(1)}
      >
        <Plus size={13} />
      </button>
    </div>
  )
}

export function Textarea(props: TextareaHTMLAttributes<HTMLTextAreaElement>): React.JSX.Element {
  return <textarea {...props} className={`ui-textarea ${props.className ?? ''}`} />
}

export function SelectPicker({
  value,
  options,
  label,
  selectedLabel,
  onChange,
  disabled = false
}: {
  value: string
  options: { value: string; label: string }[]
  label: string
  selectedLabel?: string
  onChange: (value: string) => void
  disabled?: boolean
}): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const selected = selectedLabel ?? options.find((option) => option.value === value)?.label ?? value
  return (
    <div className="ui-select" ref={ref}>
      <button
        ref={triggerRef}
        className="ui-select-trigger"
        type="button"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen(!open)}
      >
        <span>{selected}</span>
        <ChevronDown size={14} />
      </button>
      {open && (
        <AdaptivePopover
          anchorRef={triggerRef}
          matchAnchorWidth
          containerRef={menuRef}
          onDismiss={() => setOpen(false)}
        >
          <div className="ui-select-menu" role="listbox" aria-label={label}>
            {options.map((option) => (
              <button
                key={option.value}
                type="button"
                role="option"
                aria-selected={option.value === value}
                disabled={disabled}
                className={`ui-select-option${option.value === value ? ' selected' : ''}`}
                onClick={() => {
                  onChange(option.value)
                  setOpen(false)
                }}
              >
                <span>{option.label}</span>
                {option.value === value && <Check size={14} />}
              </button>
            ))}
          </div>
        </AdaptivePopover>
      )}
    </div>
  )
}

export function MultiSelectPicker({
  value,
  options,
  label,
  placeholder = 'Selecionar...',
  onChange
}: {
  value: string[]
  options: { value: string; label: string }[]
  label: string
  placeholder?: string
  onChange: (value: string[]) => void
}): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const selected = options.filter((option) => value.includes(option.value))
  const selectedLabel = selected.length
    ? selected.length <= 2
      ? selected.map((option) => option.label).join(', ')
      : tr('ui.selecionados', { count: selected.length })
    : placeholder

  function toggle(optionValue: string): void {
    onChange(
      value.includes(optionValue)
        ? value.filter((item) => item !== optionValue)
        : [...value, optionValue]
    )
  }

  return (
    <div className="ui-select ui-multi-select" ref={ref}>
      <button
        ref={triggerRef}
        className="ui-select-trigger"
        type="button"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span className={selected.length ? '' : 'ui-select-placeholder'}>{selectedLabel}</span>
        <ChevronDown size={14} />
      </button>
      {open && (
        <AdaptivePopover
          anchorRef={triggerRef}
          matchAnchorWidth
          containerRef={menuRef}
          onDismiss={() => setOpen(false)}
        >
          <div
            className="ui-select-menu"
            role="listbox"
            aria-label={label}
            aria-multiselectable="true"
          >
            {options.map((option) => {
              const selectedOption = value.includes(option.value)
              return (
                <button
                  key={option.value}
                  type="button"
                  role="option"
                  aria-selected={selectedOption}
                  className={`ui-select-option${selectedOption ? ' selected' : ''}`}
                  onClick={() => toggle(option.value)}
                >
                  <span className="ui-multi-select-check" aria-hidden="true">
                    {selectedOption && <Check size={12} />}
                  </span>
                  <span>{option.label}</span>
                </button>
              )
            })}
          </div>
        </AdaptivePopover>
      )}
    </div>
  )
}

export function ColorPicker({
  value,
  label,
  onChange,
  onConfirm,
  disabled = false
}: {
  value: string
  label: string
  onChange: (color: string) => void
  onConfirm?: (color: string) => void
  disabled?: boolean
}): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState(value)
  const selectionCommitted = useRef(false)
  const ref = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const popoverRef = useRef<HTMLDivElement>(null)
  function commit(next: string): void {
    setDraft(next)
    if (!/^#[0-9a-f]{6}$/i.test(next)) return
    if (onConfirm && selectionCommitted.current) return
    onChange(next.toLowerCase())
    if (onConfirm) {
      selectionCommitted.current = true
      onConfirm(next.toLowerCase())
      setOpen(false)
    }
  }
  return (
    <div className="ui-color-picker" ref={ref}>
      <button
        ref={triggerRef}
        type="button"
        className={onConfirm ? 'ui-button ui-button-outline' : 'ui-color-trigger'}
        disabled={disabled}
        aria-label={label}
        title={label}
        aria-expanded={open}
        onClick={() => {
          selectionCommitted.current = false
          setDraft(value)
          setOpen(!open)
        }}
      >
        {onConfirm ? (
          <>
            <Plus size={14} aria-hidden="true" /> {label}
          </>
        ) : (
          <>
            <i style={{ backgroundColor: value }} />
            <ChevronDown size={12} />
          </>
        )}
      </button>
      {open && (
        <AdaptivePopover
          anchorRef={triggerRef}
          containerRef={popoverRef}
          onDismiss={() => setOpen(false)}
        >
          <div className="ui-color-popover">
            <span className="ui-popover-label">{tr('ui.cor')}</span>
            <div className="ui-color-swatches">
              {COLOR_PICKER_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  className={`ui-color-swatch${color === value ? ' selected' : ''}`}
                  data-sound={onConfirm ? 'dedicated' : undefined}
                  style={{ backgroundColor: color }}
                  aria-label={color}
                  aria-pressed={color === value}
                  onPointerDown={(event) => event.preventDefault()}
                  onClick={() => commit(color)}
                />
              ))}
            </div>
            <label className="ui-color-hex">
              <span>HEX</span>
              <Input
                value={draft}
                maxLength={7}
                onChange={(event) => setDraft(event.target.value)}
                onBlur={() => {
                  if (!onConfirm || draft !== value) commit(draft)
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    commit(draft)
                  }
                }}
              />
            </label>
          </div>
        </AdaptivePopover>
      )}
    </div>
  )
}

export function TagMultiSelect({
  tags,
  value,
  onChange,
  maxSelected = MAX_TAGS_PER_TASK,
  label = tr('ui.selecionarTags')
}: {
  tags: Tag[]
  value: string[]
  onChange: (ids: string[]) => void
  maxSelected?: number
  label?: string
}): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const ref = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const popoverRef = useRef<HTMLDivElement>(null)
  const selectedTags = tags.filter((tag) => value.includes(tag.id))
  const filtered = useMemo(
    () =>
      tags.filter((tag) => tag.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())),
    [tags, query]
  )
  const selectedIds = selectedTags.map((tag) => tag.id)
  function toggle(id: string): void {
    if (selectedIds.includes(id)) {
      onChange(selectedIds.filter((item) => item !== id))
      return
    }
    if (isLimitReached(maxSelected, selectedIds.length)) return
    onChange([...selectedIds, id])
  }
  return (
    <div className="ui-tag-select" ref={ref}>
      <button
        ref={triggerRef}
        type="button"
        className={`ui-tag-select-trigger${open ? ' open' : ''}`}
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span className="ui-tag-selected-preview">
          {selectedTags.length ? (
            selectedTags.map((tag) => (
              <span
                className="ui-tag-chip"
                style={{ '--tag-color': tag.color } as CSSProperties}
                key={tag.id}
              >
                {tag.name}
              </span>
            ))
          ) : (
            <span className="ui-tag-placeholder">{tr('ui.adicionarTags')}</span>
          )}
        </span>
        <ChevronDown size={14} />
      </button>
      {open && (
        <AdaptivePopover
          anchorRef={triggerRef}
          containerRef={popoverRef}
          onDismiss={() => setOpen(false)}
        >
          <div className="ui-tag-popover" role="dialog" aria-label={tr('ui.selecionarTags')}>
            <label className="ui-tag-search">
              <Search size={14} />
              <input
                autoFocus
                value={query}
                placeholder={tr('ui.buscarTags')}
                onChange={(event) => setQuery(event.target.value)}
              />
              <button
                data-sound="back"
                type="button"
                aria-label={tr('ui.fecharSeletor')}
                onClick={() => setOpen(false)}
              >
                <X size={13} />
              </button>
            </label>
            {selectedTags.length > 0 && (
              <div className="ui-tag-selected-list" aria-label={tr('ui.tagsSelecionadas')}>
                {selectedTags.map((tag) => (
                  <button
                    key={tag.id}
                    type="button"
                    className="ui-tag-chip removable"
                    style={{ '--tag-color': tag.color } as CSSProperties}
                    onClick={() => toggle(tag.id)}
                  >
                    {tag.name}
                    <X size={11} />
                  </button>
                ))}
              </div>
            )}
            <div className="ui-tag-options" role="listbox" aria-multiselectable="true">
              {filtered.map((tag) => (
                <button
                  key={tag.id}
                  type="button"
                  role="option"
                  aria-selected={selectedIds.includes(tag.id)}
                  disabled={
                    !selectedIds.includes(tag.id) && isLimitReached(maxSelected, selectedIds.length)
                  }
                  className="ui-tag-option"
                  onClick={() => toggle(tag.id)}
                >
                  <span className="ui-tag-check">
                    {selectedIds.includes(tag.id) && <Check size={12} />}
                  </span>
                  <span
                    className="ui-tag-chip"
                    style={{ '--tag-color': tag.color } as CSSProperties}
                  >
                    {tag.name}
                  </span>
                </button>
              ))}
              {filtered.length === 0 && (
                <p className="ui-tag-empty">{tr('ui.nenhumaTagEncontrada')}</p>
              )}
            </div>
            <div className="ui-tag-footer">
              {maxSelected === 0
                ? tr('ui.tagsSelecionadas2', { count: selectedTags.length })
                : tr('ui.tagsSelecionadas3', { count: selectedTags.length, maxSelected })}
            </div>
          </div>
        </AdaptivePopover>
      )}
    </div>
  )
}

function NumberStepper({
  value,
  min,
  max,
  label,
  onChange
}: {
  value: number
  min: number
  max: number
  label: string
  onChange: (value: number) => void
}): React.JSX.Element {
  function set(raw: string): void {
    if (!/^\d{0,2}$/.test(raw)) return
    if (raw === '') return
    onChange(Math.max(min, Math.min(max, Number(raw))))
  }
  const format = (number: number): string => String(number).padStart(2, '0')
  return (
    <div className="ui-number-stepper">
      <button
        type="button"
        aria-label={tr('ui.diminuir', { label })}
        onClick={() => onChange((value - 1 + max + 1) % (max + 1))}
      >
        <Minus size={11} />
      </button>
      <input
        aria-label={label}
        inputMode="numeric"
        value={format(value)}
        onChange={(event) => set(event.target.value)}
      />
      <button
        type="button"
        aria-label={tr('ui.aumentar', { label })}
        onClick={() => onChange((value + 1) % (max + 1))}
      >
        <Plus size={11} />
      </button>
    </div>
  )
}

export function TimePicker({
  value,
  label,
  onChange,
  disabled = false
}: {
  value: string
  label: string
  onChange: (value: string) => void
  disabled?: boolean
}): React.JSX.Element {
  const [rawHour, rawMinute] = value.split(':')
  const parsedHour = Number(rawHour)
  const parsedMinute = Number(rawMinute)
  const hour = /^\d{1,2}$/.test(rawHour ?? '') && parsedHour <= 23 ? parsedHour : 9
  const minute = /^\d{1,2}$/.test(rawMinute ?? '') && parsedMinute <= 59 ? parsedMinute : 0
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const popoverRef = useRef<HTMLDivElement>(null)
  const hourListRef = useRef<HTMLDivElement>(null)
  const minuteListRef = useRef<HTMLDivElement>(null)
  const hours = Array.from({ length: 24 }, (_, index) => index)
  const minutes = Array.from({ length: 60 }, (_, index) => index)

  useEffect(() => {
    if (!open || disabled) return
    const frame = window.requestAnimationFrame(() => {
      hourListRef.current
        ?.querySelector<HTMLElement>('[aria-selected="true"]')
        ?.scrollIntoView({ block: 'center' })
      minuteListRef.current
        ?.querySelector<HTMLElement>('[aria-selected="true"]')
        ?.scrollIntoView({ block: 'center' })
      if (document.activeElement === triggerRef.current) {
        hourListRef.current
          ?.querySelector<HTMLButtonElement>('[aria-selected="true"]')
          ?.focus({ preventScroll: true })
      }
    })
    return () => window.cancelAnimationFrame(frame)
  }, [disabled, hour, minute, open])

  function setTime(nextHour: number, nextMinute: number): void {
    onChange(`${String(nextHour).padStart(2, '0')}:${String(nextMinute).padStart(2, '0')}`)
  }

  function handleOptionKeyDown(
    event: React.KeyboardEvent<HTMLDivElement>,
    part: 'hour' | 'minute'
  ): void {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    const options = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="option"]')
    )
    const activeIndex = options.indexOf(document.activeElement as HTMLButtonElement)
    if (activeIndex < 0) return
    event.preventDefault()
    const offset = event.key === 'ArrowDown' ? 1 : -1
    const nextIndex = (activeIndex + offset + options.length) % options.length
    const nextOption = options[nextIndex]
    nextOption.focus()
    const nextValue = Number(nextOption.dataset.value)
    if (part === 'hour') setTime(nextValue, minute)
    else setTime(hour, nextValue)
  }

  return (
    <div className="ui-time-picker">
      <button
        ref={triggerRef}
        className="ui-time-trigger"
        type="button"
        disabled={disabled}
        aria-label={`${label}: ${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`}
        aria-haspopup="dialog"
        aria-expanded={open && !disabled}
        onClick={() => setOpen((current) => !current)}
      >
        <Clock3 size={14} aria-hidden="true" />
        <span>
          {String(hour).padStart(2, '0')}:{String(minute).padStart(2, '0')}
        </span>
        <ChevronDown size={13} aria-hidden="true" />
      </button>
      {open && !disabled && (
        <AdaptivePopover
          anchorRef={triggerRef}
          containerRef={popoverRef}
          onDismiss={() => setOpen(false)}
        >
          <div className="ui-time-popover" role="dialog" aria-label={label}>
            <header className="ui-time-popover-header">
              <span>{tr('ui.selecionarHorario')}</span>
              <strong>
                {String(hour).padStart(2, '0')}:{String(minute).padStart(2, '0')}
              </strong>
            </header>
            <div className="ui-time-columns">
              <section className="ui-time-column">
                <h3>{tr('ui.hora')}</h3>
                <div
                  ref={hourListRef}
                  className="ui-time-options"
                  role="listbox"
                  aria-label={tr('ui.hora2', { label })}
                  onKeyDown={(event) => handleOptionKeyDown(event, 'hour')}
                >
                  {hours.map((option) => (
                    <button
                      key={option}
                      type="button"
                      role="option"
                      data-value={option}
                      tabIndex={option === hour ? 0 : -1}
                      aria-selected={option === hour}
                      className="ui-time-option"
                      onClick={() => setTime(option, minute)}
                    >
                      {String(option).padStart(2, '0')}
                    </button>
                  ))}
                </div>
              </section>
              <section className="ui-time-column">
                <h3>{tr('ui.minuto')}</h3>
                <div
                  ref={minuteListRef}
                  className="ui-time-options"
                  role="listbox"
                  aria-label={tr('ui.minuto2', { label })}
                  onKeyDown={(event) => handleOptionKeyDown(event, 'minute')}
                >
                  {minutes.map((option) => (
                    <button
                      key={option}
                      type="button"
                      role="option"
                      data-value={option}
                      tabIndex={option === minute ? 0 : -1}
                      aria-selected={option === minute}
                      className="ui-time-option"
                      onClick={() => setTime(hour, option)}
                    >
                      {String(option).padStart(2, '0')}
                    </button>
                  ))}
                </div>
              </section>
            </div>
            <footer className="ui-time-popover-footer">
              <Button type="button" variant="primary" onClick={() => setOpen(false)}>
                {tr('ui.concluir')}
              </Button>
            </footer>
          </div>
        </AdaptivePopover>
      )}
    </div>
  )
}

export function DateTimePicker({
  value,
  label,
  onChange,
  allowTextEntry = false,
  quickDates,
  quickDatesSide = 'right'
}: {
  value: string
  label: string
  onChange: (value: string) => void
  allowTextEntry?: boolean
  quickDates?: { label: string; value: string }[]
  quickDatesSide?: 'left' | 'right'
}): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const [month, setMonth] = useState(() =>
    value ? new Date(`${value.slice(0, 10)}T12:00:00`) : new Date()
  )
  const ref = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const popoverRef = useRef<HTMLDivElement>(null)
  useDismissPopover(ref, () => setOpen(false), popoverRef)
  const [datePart, timePart] = value ? value.split('T') : ['', '']
  const [hour, minute] = (timePart || DEFAULT_SCHEDULE_TIME).split(':').map(Number)
  const selected = datePart ? new Date(`${datePart}T12:00:00`) : null
  const firstWeekday = new Date(month.getFullYear(), month.getMonth(), 1).getDay()
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()
  const cells: (number | null)[] = [
    ...Array(firstWeekday).fill(null),
    ...Array.from({ length: daysInMonth }, (_, index) => index + 1)
  ]
  while (cells.length % 7) cells.push(null)
  function chooseDay(day: number): void {
    const date = new Date(month.getFullYear(), month.getMonth(), day)
    const dateText = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    onChange(`${dateText}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`)
  }
  function chooseTime(nextHour: number, nextMinute: number): void {
    if (!datePart) return
    onChange(
      `${datePart}T${String(nextHour).padStart(2, '0')}:${String(nextMinute).padStart(2, '0')}`
    )
  }
  const labelText = selected
    ? new Intl.DateTimeFormat(language(), { dateStyle: 'medium' }).format(selected)
    : tr('ui.selecionarData')
  const calendarPopover = open ? (
    <div
      className={`ui-calendar-popover${quickDates ? ' has-quick-dates' : ''}${quickDates && quickDatesSide === 'left' ? ' quick-dates-left' : ''}`}
      role="dialog"
      aria-label={label}
    >
      <div className="ui-calendar-main">
        <header className="ui-calendar-header">
          <button
            type="button"
            aria-label={tr('ui.mesAnterior')}
            onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}
          >
            <ChevronLeft size={14} />
          </button>
          <strong>
            {new Intl.DateTimeFormat(language(), { month: 'long', year: 'numeric' }).format(month)}
          </strong>
          <button
            type="button"
            aria-label={tr('ui.proximoMes')}
            onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}
          >
            <ChevronRight size={14} />
          </button>
        </header>
        {allowTextEntry && (
          <label className="ui-calendar-datetime-entry">
            <span>{tr('ui.digitarDataEHora')}</span>
            <input
              type="datetime-local"
              aria-label={tr('ui.digitarDataEHora2', { label })}
              value={datePart ? `${datePart}T${timePart || DEFAULT_SCHEDULE_TIME}` : ''}
              onChange={(event) => {
                const next = event.currentTarget.value
                if (next) setMonth(new Date(`${next.slice(0, 10)}T12:00:00`))
                onChange(next)
              }}
            />
          </label>
        )}
        <div className="ui-calendar-grid">
          {['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map((day, index) => (
            <span className="ui-calendar-weekday" key={`${day}${index}`}>
              {day}
            </span>
          ))}
          {cells.map((day, index) =>
            day ? (
              <button
                type="button"
                key={`${month.getMonth()}-${day}`}
                className={`ui-calendar-day${selected?.getDate() === day && selected.getMonth() === month.getMonth() && selected.getFullYear() === month.getFullYear() ? ' selected' : ''}${new Date().toDateString() === new Date(month.getFullYear(), month.getMonth(), day).toDateString() ? ' today' : ''}`}
                onClick={() => chooseDay(day)}
              >
                {day}
              </button>
            ) : (
              <span key={`empty-${index}`} />
            )
          )}
        </div>
        <div className="ui-calendar-time">
          <span>{tr('ui.horario')}</span>
          <NumberStepper
            label={tr('ui.hora3')}
            value={hour}
            min={0}
            max={23}
            onChange={(next) => chooseTime(next, minute)}
          />
          <b>:</b>
          <NumberStepper
            label={tr('ui.minutos')}
            value={minute}
            min={0}
            max={59}
            onChange={(next) => chooseTime(hour, next)}
          />
        </div>
        <footer className="ui-calendar-footer">
          <Button
            variant="ghost"
            type="button"
            onClick={() => {
              onChange('')
              setOpen(false)
            }}
          >
            {tr('ui.limpar')}
          </Button>
          <Button
            variant="primary"
            type="button"
            onClick={() => {
              if (!datePart) {
                const today = new Date()
                onChange(
                  `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
                )
              }
              setOpen(false)
            }}
          >
            {tr('ui.concluir')}
          </Button>
        </footer>
      </div>
      {quickDates && (
        <aside className="ui-calendar-quick-dates" aria-label={tr('ui.datasRapidas')}>
          <strong>{tr('ui.datasRapidas')}</strong>
          <div>
            {quickDates.map(({ label: presetLabel, value: presetValue }) => (
              <button
                key={presetLabel}
                type="button"
                onClick={() => {
                  onChange(presetValue)
                  setOpen(false)
                }}
              >
                {presetLabel}
              </button>
            ))}
          </div>
        </aside>
      )}
    </div>
  ) : null
  return (
    <div className="ui-datetime" ref={ref}>
      <button
        ref={triggerRef}
        type="button"
        className={`ui-datetime-trigger${open ? ' open' : ''}`}
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span>
          {labelText}
          {selected && (
            <small>
              {String(hour).padStart(2, '0')}:{String(minute).padStart(2, '0')}
            </small>
          )}
        </span>
        <ChevronDown size={14} />
      </button>
      {open && (
        <AdaptivePopover anchorRef={triggerRef} containerRef={popoverRef}>
          {calendarPopover}
        </AdaptivePopover>
      )}
    </div>
  )
}

function useDismissPopover(
  ref: { current: HTMLElement | null },
  dismiss: () => void,
  extraRef?: { current: HTMLElement | null }
): void {
  useEffect(() => {
    function onPointerDown(event: PointerEvent): void {
      if (
        event.target instanceof Node &&
        !ref.current?.contains(event.target) &&
        !extraRef?.current?.contains(event.target)
      )
        dismiss()
    }
    function onKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') dismiss()
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [ref, dismiss, extraRef])
}
