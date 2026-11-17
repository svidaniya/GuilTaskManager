import { useRef, useState } from 'react'
import { Check, ChevronDown, Flag, Plus, Trash2, X } from 'lucide-react'
import type { Task, TaskPriority, Tag, UpdateTaskInput } from '../../../../shared/task'
import {
  Button,
  Checkbox,
  ContentSection,
  DateTimePicker,
  Input,
  TagMultiSelect,
  Textarea
} from '../../components/ui'
import { useDismissDetailsOnOutsideClick } from './useDismissDetailsOnOutsideClick'
import {
  formatEstimate,
  getPresetDate,
  parseDuration,
  toIsoDateTime,
  toLocalDateTime
} from './taskUtils'
import { TimeTrackerControl } from './TimeTrackerControl'

export function TaskDetailsDialog({
  task,
  tags,
  error,
  onOpenAppearance,
  onRefresh,
  onClose,
  onSave,
  trackerActive,
  trackerStartedAt,
  trackedSeconds,
  currentTime,
  onTrackerToggle,
  trackerDisabled,
  trackerUnavailable,
  trackerRunning,
  onAdjustTime
}: {
  task: Task
  tags: Tag[]
  error: string
  onOpenAppearance: () => void
  onRefresh: () => Promise<void>
  onClose: () => void
  onSave: (input: UpdateTaskInput) => Promise<boolean>
  trackerActive: boolean
  trackerStartedAt: string | null
  trackedSeconds: number
  currentTime: number
  onTrackerToggle: (taskId: string, active: boolean) => void
  trackerDisabled: boolean
  trackerUnavailable: boolean
  trackerRunning: boolean
  onAdjustTime: (taskId: string, seconds: number) => Promise<void>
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
  const [completeWhenSubtasksComplete, setCompleteWhenSubtasksComplete] = useState(
    task.completeWhenSubtasksComplete
  )
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('')
  const [subtaskError, setSubtaskError] = useState('')
  const [subtaskBusy, setSubtaskBusy] = useState(false)
  const [adjustDuration, setAdjustDuration] = useState('')
  const [adjustError, setAdjustError] = useState('')
  const [adjustBusy, setAdjustBusy] = useState(false)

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
        tagIds: selectedTagIds,
        completeWhenSubtasksComplete
      })
    } finally {
      setIsSaving(false)
    }
  }

  async function addSubtask(): Promise<void> {
    if (!newSubtaskTitle.trim()) return
    setSubtaskBusy(true)
    try {
      await window.api.tasks.create({ title: newSubtaskTitle, parentTaskId: task.id })
      setNewSubtaskTitle('')
      setSubtaskError('')
      await onRefresh()
    } catch (error) {
      setSubtaskError(
        error instanceof Error ? error.message : 'Não foi possível criar a subtarefa.'
      )
    } finally {
      setSubtaskBusy(false)
    }
  }

  async function mutateSubtask(operation: () => Promise<unknown>): Promise<void> {
    setSubtaskBusy(true)
    try {
      await operation()
      await onRefresh()
      setSubtaskError('')
    } catch (error) {
      setSubtaskError(
        error instanceof Error ? error.message : 'Não foi possível atualizar a subtarefa.'
      )
    } finally {
      setSubtaskBusy(false)
    }
  }

  async function adjustTime(direction: 1 | -1): Promise<void> {
    let seconds: number
    try {
      const parsed = parseDuration(adjustDuration)
      if (!parsed) throw new Error('Informe um tempo maior que zero.')
      seconds = parsed * direction
    } catch (error) {
      setAdjustError(error instanceof Error ? error.message : 'Duração inválida.')
      return
    }
    setAdjustBusy(true)
    try {
      await onAdjustTime(task.id, seconds)
      setAdjustDuration('')
      setAdjustError('')
    } catch (error) {
      setAdjustError(error instanceof Error ? error.message : 'Não foi possível ajustar o tempo.')
    } finally {
      setAdjustBusy(false)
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
        className="task-dialog p-3"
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
          <ContentSection
            title="Informações gerais"
            className="form-field full-field task-form-section"
          >
            <label className="form-field">
              <span>Título</span>
              <Input
                autoFocus
                maxLength={500}
                required
                value={title}
                onChange={(event) => setTitle(event.target.value)}
              />
            </label>
            <label className="form-field mt-4">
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
          </ContentSection>
          <ContentSection title="Data e tempo" className="form-field full-field task-form-section">
            <div className="task-date-fields">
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
              <fieldset className="form-field estimate-field full-field">
                <legend>
                  Estimativa de duração <small>Opcional</small>
                </legend>
                <p>
                  Tempo previsto para realizar a tarefa, independente das datas. Use d, h, m e s.
                </p>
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
            </div>
          </ContentSection>
          <ContentSection title="Marcadores" className="form-field full-field task-form-section">
            <div className="task-marker-fields">
              <label className="form-field priority-field">
                <span>
                  Prioridade <small>Opcional</small>
                </span>
                <PriorityPicker priority={priority} onChange={setPriority} />
              </label>
              <div className="form-field tag-select-field">
                <span>
                  Tags <small>Opcional</small>
                </span>
                {tags.length ? (
                  <TagMultiSelect tags={tags} value={selectedTagIds} onChange={setSelectedTagIds} />
                ) : (
                  <a
                    className="subtle-link tag-empty-action"
                    href="#preferencias"
                    onClick={(event) => {
                      event.preventDefault()
                      onOpenAppearance()
                    }}
                  >
                    Cadastre uma tag aqui
                  </a>
                )}
              </div>
            </div>
          </ContentSection>
          <ContentSection
            title="Subtarefas"
            className="form-field full-field task-form-section subtasks-section"
            collapsible
            defaultCollapsed
          >
            <p className="subtasks-progress-label">
              {task.subtaskProgress.completed} de {task.subtaskProgress.total} concluídas
              {task.subtaskProgress.total > 0 && (
                <strong>
                  {Math.round((task.subtaskProgress.completed / task.subtaskProgress.total) * 100)}%
                </strong>
              )}
            </p>
            <div
              className="subtask-progress mb-2"
              role="progressbar"
              aria-label="Progresso das subtarefas"
              aria-valuenow={task.subtaskProgress.completed}
              aria-valuemin={0}
              aria-valuemax={task.subtaskProgress.total}
            >
              <span
                style={{
                  width: `${task.subtaskProgress.total ? (task.subtaskProgress.completed / task.subtaskProgress.total) * 100 : 0}%`
                }}
              />
            </div>
            {task.subtasks.map((subtask) => {
              const completed = subtask.completedAt !== null
              return (
                <div className={`subtask-row${completed ? ' completed' : ''}`} key={subtask.id}>
                  <button
                    className="subtask-check"
                    type="button"
                    aria-label={`${completed ? 'Reabrir' : 'Concluir'} ${subtask.title}`}
                    disabled={subtaskBusy}
                    onClick={() =>
                      void mutateSubtask(() =>
                        completed
                          ? window.api.tasks.reopen(subtask.id)
                          : window.api.tasks.complete(subtask.id)
                      )
                    }
                  >
                    {completed && <Check size={12} />}
                  </button>
                  <Input
                    aria-label="Nome da subtarefa"
                    defaultValue={subtask.title}
                    maxLength={500}
                    onBlur={(event) => {
                      const title = event.target.value.trim()
                      if (title && title !== subtask.title)
                        void mutateSubtask(() => window.api.tasks.update(subtask.id, { title }))
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault()
                        event.currentTarget.blur()
                      }
                    }}
                  />
                  <button
                    className="task-icon-action delete-action"
                    type="button"
                    aria-label={`Excluir ${subtask.title}`}
                    disabled={subtaskBusy}
                    onClick={() => void mutateSubtask(() => window.api.tasks.delete(subtask.id))}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              )
            })}
            <div className="subtask-create-form">
              <Plus size={14} aria-hidden="true" />
              <Input
                aria-label="Título da nova subtarefa"
                placeholder="Adicionar subtarefa..."
                maxLength={500}
                value={newSubtaskTitle}
                onChange={(event) => setNewSubtaskTitle(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    void addSubtask()
                  }
                }}
              />
              <Button
                variant="outline"
                type="button"
                disabled={!newSubtaskTitle.trim() || subtaskBusy}
                onClick={() => void addSubtask()}
              >
                Adicionar
              </Button>
            </div>
            {subtaskError && (
              <span className="field-error" role="alert">
                {subtaskError}
              </span>
            )}
            <div className="mt-4">
              <Checkbox
                checked={completeWhenSubtasksComplete}
                onChange={setCompleteWhenSubtasksComplete}
              >
                Concluir tarefa ao finalizar subtarefas
              </Checkbox>
            </div>
          </ContentSection>
          <ContentSection
            collapsible={true}
            defaultCollapsed={true}
            title="Rastreamento de tempo"
            className="form-field full-field task-form-section"
          >
            <div className="task-time-adjust">
              <div className="flex flex-row gap-2 items-center">
                <label className="form-field task-time-adjust-input">
                  <span>
                    Ajuste manual
                  </span>


                  <div className="task-time-adjust-actions flex flex-row h-10 items-center">
                    <Input
                      aria-label="Tempo para adicionar ou retirar"
                      className="duration-input task-time-adjust-field"
                      placeholder="Ex.: 1h 20m"
                      value={adjustDuration}
                      disabled={trackerRunning || adjustBusy}
                      onChange={(event) => {
                        setAdjustDuration(event.target.value)
                        setAdjustError('')
                      }}
                    />
                    <Button
                      variant="outline"
                      type="button"
                      disabled={trackerRunning || adjustBusy || !adjustDuration.trim()}
                      onClick={() => void adjustTime(-1)}
                    >
                      Retirar
                    </Button>
                    <Button
                      variant="secondary"
                      type="button"
                      disabled={trackerRunning || adjustBusy || !adjustDuration.trim()}
                      onClick={() => void adjustTime(1)}
                    >
                      Adicionar
                    </Button>
                  </div>


                </label>

              </div>

              <div className="task-dialog-tracker">
                <span className="task-tracker-total-label">Tempo</span>
                <TimeTrackerControl
                  taskId={task.id}
                  taskTitle={task.title}
                  active={trackerActive}
                  startedAt={trackerStartedAt}
                  totalSeconds={trackedSeconds}
                  currentTime={currentTime}
                  onToggle={onTrackerToggle}
                  compact
                  disabled={trackerDisabled || (trackerUnavailable && !trackerActive)}
                />
              </div>
              {adjustError && (
                <span className="field-error" role="alert">
                  {adjustError}
                </span>
              )}
            </div>
          </ContentSection>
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
