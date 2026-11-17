import { useRef, useState } from 'react'
import { Check, ChevronDown, Flag, X } from 'lucide-react'
import type { Task, TaskPriority, Tag, UpdateTaskInput } from '../../../../shared/task'
import { Button, DateTimePicker, Input, TagMultiSelect, Textarea } from '../../components/ui'
import { useDismissDetailsOnOutsideClick } from './useDismissDetailsOnOutsideClick'
import {
  formatEstimate,
  getPresetDate,
  parseDuration,
  toIsoDateTime,
  toLocalDateTime
} from './taskUtils'

export function TaskDetailsDialog({
  task,
  tags,
  error,
  onOpenAppearance,
  onClose,
  onSave
}: {
  task: Task
  tags: Tag[]
  error: string
  onOpenAppearance: () => void
  onClose: () => void
  onSave: (input: UpdateTaskInput) => Promise<boolean>
}): React.JSX.Element {
  const [title, setTitle] = useState(task.title)
  const [description, setDescription] = useState(task.description)
  const [startAt, setStartAt] = useState(toLocalDateTime(task.startAt))
  const [dueAt, setDueAt] = useState(toLocalDateTime(task.dueAt))
  const [estimate, setEstimate] = useState(formatEstimate(task.estimatedSeconds))
  const [estimateError, setEstimateError] = useState('')
  const [priority, setPriority] = useState<TaskPriority | null>(task.priority)
  const [isSaving, setIsSaving] = useState(false)
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>(task.tags.map((tag) => tag.id))

  function changeStartAt(value: string): void {
    setStartAt(value)
    if (value && dueAt && value > dueAt) setDueAt('')
  }

  function changeDueAt(value: string): void {
    setDueAt(value)
    if (value && startAt && value < startAt) setStartAt('')
  }

  async function submit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    let estimatedSeconds: number | null
    try {
      estimatedSeconds = parseDuration(estimate)
      setEstimateError('')
    } catch (parseError) {
      setEstimateError(parseError instanceof Error ? parseError.message : 'Estimativa inválida.')
      return
    }
    setIsSaving(true)
    try {
      await onSave({
        title,
        description,
        startAt: toIsoDateTime(startAt),
        dueAt: toIsoDateTime(dueAt),
        estimatedSeconds,
        priority,
        tagIds: selectedTagIds
      })
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div
      className="dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section
        className="task-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="task-dialog-title"
      >
        <header className="task-dialog-header">
          <div>
            <p className="eyebrow">DETALHES DA TAREFA</p>
            <h2 id="task-dialog-title">Editar tarefa</h2>
          </div>
          <button
            className="task-icon-action"
            type="button"
            aria-label="Fechar detalhes"
            onClick={onClose}
          >
            <X size={17} />
          </button>
        </header>
        <form className="task-details-form" onSubmit={submit}>
          <label className="form-field full-field">
            <span>Título</span>
            <Input
              autoFocus
              maxLength={500}
              required
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
          </label>
          <label className="form-field full-field">
            <span>
              Descrição <small>Opcional</small>
            </span>
            <Textarea
              maxLength={10000}
              rows={4}
              placeholder="Adicione contexto ou informações úteis..."
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </label>
          <DateTimeField
            label="Data e hora de início"
            field="start"
            value={startAt}
            onChange={changeStartAt}
          />
          <DateTimeField
            label="Data e hora limite"
            field="due"
            value={dueAt}
            onChange={changeDueAt}
          />
          <fieldset className="form-field estimate-field">
            <legend>
              Estimativa de duração <small>Opcional</small>
            </legend>
            <p>Tempo previsto para realizar a tarefa, independente das datas. Use d, h, m e s.</p>
            <Input
              aria-label="Estimativa de duração"
              className="duration-input"
              type="text"
              inputMode="text"
              placeholder="Ex.: 1d 1h 20m 5s"
              value={estimate}
              onChange={(event) => {
                setEstimate(event.target.value)
                setEstimateError('')
              }}
            />
            {estimateError && (
              <span className="field-error" role="alert">
                {estimateError}
              </span>
            )}
          </fieldset>
          <label className="form-field priority-field">
            <span>
              Prioridade <small>Opcional</small>
            </span>
            <PriorityPicker priority={priority} onChange={setPriority} />
          </label>
          <fieldset className="form-field full-field tag-select-field">
            <legend>
              Tags <small>Opcional</small>
            </legend>
            {tags.length ? (
              <TagMultiSelect tags={tags} value={selectedTagIds} onChange={setSelectedTagIds} />
            ) : (
              <a
                className="subtle-link"
                href="#preferencias"
                onClick={(event) => {
                  event.preventDefault()
                  onOpenAppearance()
                }}
              >
                Cadastre uma tag aqui
              </a>
            )}
          </fieldset>
          {error && (
            <p className="task-error dialog-error" role="alert">
              {error}
            </p>
          )}
          <footer className="task-dialog-footer">
            <Button variant="secondary" className="dialog-cancel" type="button" onClick={onClose}>
              Cancelar
            </Button>
            <Button variant="primary" className="dialog-save" type="submit" disabled={isSaving}>
              {isSaving ? 'Salvando...' : 'Salvar alterações'}
            </Button>
          </footer>
        </form>
      </section>
    </div>
  )
}

export function PriorityPicker({
  priority,
  onChange
}: {
  priority: TaskPriority | null
  onChange: (priority: TaskPriority | null) => void
}): React.JSX.Element {
  const pickerRef = useRef<HTMLDetailsElement>(null)
  useDismissDetailsOnOutsideClick(pickerRef)
  const priorities: (TaskPriority | null)[] = [null, 'Urgente', 'Alta', 'Normal', 'Baixa']
  const selectedLabel = priority ?? 'Sem prioridade'
  return (
    <details ref={pickerRef} className="priority-picker">
      <summary
        className={`priority-picker-trigger ${priority ? `priority-${priority.toLowerCase()}` : 'priority-none'}`}
      >
        <Flag size={14} fill={priority ? 'currentColor' : 'none'} />
        <span>{selectedLabel}</span>
        <ChevronDown size={13} />
      </summary>
      <div className="priority-menu" role="menu">
        {priorities.map((item) => (
          <button
            key={item ?? 'none'}
            className={`priority-menu-item ${item ? `priority-${item.toLowerCase()}` : 'priority-none'}${item === priority ? ' selected' : ''}`}
            type="button"
            role="menuitemradio"
            aria-checked={item === priority}
            onClick={(event) => {
              onChange(item)
              event.currentTarget.closest('details')?.removeAttribute('open')
            }}
          >
            <Flag size={14} fill={item ? 'currentColor' : 'none'} />
            <span>{item ?? 'Sem prioridade'}</span>
            {item === priority && <Check size={14} />}
          </button>
        ))}
      </div>
    </details>
  )
}

export function DateTimeField({
  label,
  field,
  value,
  onChange
}: {
  label: string
  field: 'start' | 'due'
  value: string
  onChange: (value: string) => void
}): React.JSX.Element {
  const pickerRef = useRef<HTMLDetailsElement>(null)
  useDismissDetailsOnOutsideClick(pickerRef)
  const presets = [
    { id: 'today', label: 'Hoje' },
    { id: 'later', label: 'Mais tarde' },
    { id: 'tomorrow', label: 'Amanhã' },
    { id: 'weekend', label: 'Este final de semana' },
    { id: 'nextWeek', label: 'Semana que vem' },
    { id: 'nextWeekend', label: 'Próximo final de semana' },
    { id: 'twoWeeks', label: '2 semanas' },
    { id: 'fourWeeks', label: '4 semanas' }
  ]

  return (
    <div className="form-field date-time-field">
      <span>
        {label} <small>Opcional</small>
      </span>
      <DateTimePicker label={label} value={value} onChange={onChange} />
      <div className="date-field-actions">
        <details ref={pickerRef} className="quick-date-picker">
          <summary>Datas rápidas</summary>
          <div className="quick-date-menu">
            {presets.map(({ id, label: presetLabel }) => (
              <button
                key={id}
                type="button"
                onClick={(event) => {
                  onChange(getPresetDate(id, field))
                  event.currentTarget.closest('details')?.removeAttribute('open')
                }}
              >
                {presetLabel}
              </button>
            ))}
          </div>
        </details>
      </div>
    </div>
  )
}
