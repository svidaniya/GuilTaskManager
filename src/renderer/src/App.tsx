import { useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronDown,
  CirclePlus,
  Flag,
  Layers3,
  ListTodo,
  Moon,
  Pencil,
  RotateCcw,
  Settings2,
  Sun,
  Tag as TagIcon,
  Trash2,
  X
} from 'lucide-react'
import type {
  Task,
  TaskPriority,
  TaskStatus,
  UpdateTaskInput,
  TaskStatusDefinition,
  Tag,
  TagInput
} from '../../shared/task'
import {
  Button,
  ColorPicker,
  DateTimePicker,
  Input,
  SelectPicker,
  TagMultiSelect,
  Textarea
} from './components/ui'

type Section = 'home' | 'appearance'
type Theme = 'dark' | 'light'

const sections = [
  { id: 'home' as const, label: 'Tarefas', icon: ListTodo },
  { id: 'appearance' as const, label: 'Aparência', icon: Settings2 }
]

function App(): React.JSX.Element {
  const [section, setSection] = useState<Section>('home')
  const [theme, setTheme] = useState<Theme>('dark')
  const [version, setVersion] = useState('')
  const [storageError, setStorageError] = useState(false)

  useEffect(() => {
    window.api
      .getAppVersion()
      .then(setVersion)
      .catch(() => setVersion(''))
    window.api.storage
      .get('appearance.theme')
      .then((savedTheme) => {
        if (savedTheme === 'dark' || savedTheme === 'light') setTheme(savedTheme)
      })
      .catch(() => setStorageError(true))
  }, [])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])

  function selectTheme(nextTheme: Theme): void {
    setTheme(nextTheme)
    window.api.storage.set('appearance.theme', nextTheme).then(
      () => setStorageError(false),
      () => setStorageError(true)
    )
  }

  const currentSection = sections.find((item) => item.id === section)!

  return (
    <div className="app-shell">
      <aside className="sidebar" aria-label="Navegação principal">
        <div className="workspace-switcher">
          <span className="brand-mark" aria-hidden="true">
            <Check size={17} strokeWidth={2.8} />
          </span>
          <span className="workspace-copy">
            <span className="workspace-name">GuiL</span>
            <span className="workspace-caption">Pessoal</span>
          </span>
        </div>

        <div className="sidebar-section-label">ESPAÇO DE TRABALHO</div>
        <nav className="primary-nav">
          {sections.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              className={`nav-item${section === id ? ' active' : ''}`}
              type="button"
              aria-label={label}
              title={label}
              aria-current={section === id ? 'page' : undefined}
              onClick={() => setSection(id)}
            >
              <Icon size={17} strokeWidth={1.8} />
              <span>{label}</span>
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="profile-card" aria-label="Espaço pessoal">
            <span className="profile-avatar">G</span>
            <span className="profile-copy">
              <span className="profile-name">Meu espaço</span>
              <span className="profile-caption">Uso pessoal</span>
            </span>
            <span className="online-indicator" aria-label="Disponível" />
          </div>
        </div>
      </aside>

      <main className="main-panel">
        <header className="topbar">
          <div className="breadcrumbs" aria-label="Localização atual">
            <span>GuiL</span>
            <span className="breadcrumb-divider">/</span>
            <span className="breadcrumb-current">{currentSection.label}</span>
          </div>
          <div className="topbar-actions">
            <span className="offline-indicator">
              <span /> Armazenamento local
            </span>
            <button
              className="icon-button theme-quick-toggle"
              type="button"
              aria-label={theme === 'dark' ? 'Ativar tema claro' : 'Ativar tema escuro'}
              title={theme === 'dark' ? 'Ativar tema claro' : 'Ativar tema escuro'}
              onClick={() => selectTheme(theme === 'dark' ? 'light' : 'dark')}
            >
              {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
            </button>
            <span className="topbar-avatar" aria-hidden="true">
              G
            </span>
          </div>
        </header>

        <div className="page-content">
          {section === 'home' ? (
            <HomePage onOpenAppearance={() => setSection('appearance')} version={version} />
          ) : (
            <AppearancePage theme={theme} onSelectTheme={selectTheme} storageError={storageError} />
          )}
        </div>
      </main>
    </div>
  )
}

function HomePage({
  onOpenAppearance,
  version
}: {
  onOpenAppearance: () => void
  version: string
}): React.JSX.Element {
  return (
    <section className="page-section" aria-labelledby="page-title">
      <div className="page-heading">
        <div>
          <p className="eyebrow">SEU ESPAÇO PESSOAL</p>
          <h1 id="page-title">Tarefas</h1>
          <p className="page-description">Organize suas atividades em um só lugar.</p>
        </div>
        {version && <span className="version-badge">v{version}</span>}
      </div>

      <div className="welcome-panel">
        <div className="welcome-illustration" aria-hidden="true">
          <div className="illustration-orbit orbit-one" />
          <div className="illustration-orbit orbit-two" />
          <div className="illustration-core">
            <Layers3 size={25} strokeWidth={1.6} />
          </div>
          <span className="illustration-dot dot-one" />
          <span className="illustration-dot dot-two" />
          <span className="illustration-dot dot-three" />
        </div>
        <div className="welcome-copy">
          <span className="welcome-kicker">BEM-VINDO AO GUIL</span>
          <h2>Seu espaço, no seu ritmo.</h2>
          <p>Cadastre suas atividades, atualize o status e acompanhe o que precisa ser feito.</p>
          <button className="text-action" type="button" onClick={onOpenAppearance}>
            Personalizar aparência <ArrowUpRight size={15} />
          </button>
        </div>
        <div className="welcome-decoration" aria-hidden="true" />
      </div>

      <TaskWorkspace onOpenAppearance={onOpenAppearance} />
    </section>
  )
}

function TaskWorkspace({ onOpenAppearance }: { onOpenAppearance: () => void }): React.JSX.Element {
  const [tasks, setTasks] = useState<Task[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [newTitle, setNewTitle] = useState('')
  const [error, setError] = useState('')
  const [selectedTask, setSelectedTask] = useState<Task | null>(null)
  const [currentTime, setCurrentTime] = useState(0)
  const [statuses, setStatuses] = useState<TaskStatusDefinition[]>([])
  const [tags, setTags] = useState<Tag[]>([])

  useEffect(() => {
    window.api.statuses
      .list()
      .then(setStatuses)
      .catch(() => setStatuses([]))
    window.api.tags
      .list()
      .then(setTags)
      .catch((loadError: unknown) =>
        setError(
          loadError instanceof Error ? loadError.message : 'Não foi possível carregar as tags.'
        )
      )
  }, [])

  useEffect(() => {
    const interval = window.setInterval(() => setCurrentTime(Date.now()), 60_000)
    return () => window.clearInterval(interval)
  }, [])

  useEffect(() => {
    let ignore = false
    window.api.tasks
      .list()
      .then((loadedTasks) => {
        if (ignore) return
        setTasks(loadedTasks)
        setCurrentTime(Date.now())
        setError('')
      })
      .catch((loadError: unknown) => {
        if (ignore) return
        setError(
          loadError instanceof Error ? loadError.message : 'Não foi possível carregar as tarefas.'
        )
      })
      .finally(() => {
        if (!ignore) setIsLoading(false)
      })
    return () => {
      ignore = true
    }
  }, [])

  async function createTask(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    try {
      const task = await window.api.tasks.create({ title: newTitle })
      setTasks((current) => [...current, task])
      setNewTitle('')
      setError('')
    } catch (createError) {
      setError(
        createError instanceof Error ? createError.message : 'Não foi possível criar a tarefa.'
      )
    }
  }

  async function updateTask(task: Task, operation: () => Promise<Task>): Promise<boolean> {
    try {
      const updatedTask = await operation()
      setTasks((current) => current.map((item) => (item.id === task.id ? updatedTask : item)))
      setError('')
      return true
    } catch (updateError) {
      setError(
        updateError instanceof Error ? updateError.message : 'Não foi possível atualizar a tarefa.'
      )
      return false
    }
  }

  async function removeTask(task: Task): Promise<void> {
    if (
      !window.confirm(`Excluir “${task.title}” permanentemente? Esta ação não pode ser desfeita.`)
    )
      return
    try {
      await window.api.tasks.delete(task.id)
      setTasks((current) => current.filter((item) => item.id !== task.id))
      setError('')
    } catch (deleteError) {
      setError(
        deleteError instanceof Error ? deleteError.message : 'Não foi possível excluir a tarefa.'
      )
    }
  }

  return (
    <div className="task-workspace">
      <div className="section-caption-row task-section-heading">
        <div>
          <h2 className="subheading">Todas as tarefas</h2>
          <p className="subheading-description">
            {tasks.length} {tasks.length === 1 ? 'tarefa' : 'tarefas'}
          </p>
        </div>
      </div>

      <form className="task-create-form" onSubmit={createTask}>
        <CirclePlus size={17} aria-hidden="true" />
        <Input
          aria-label="Título da nova tarefa"
          maxLength={500}
          placeholder="Adicionar uma tarefa..."
          required
          value={newTitle}
          onChange={(event) => setNewTitle(event.target.value)}
        />
        <Button
          variant="outline"
          className="create-task-button"
          type="submit"
          disabled={!newTitle.trim()}
        >
          Adicionar
        </Button>
      </form>

      {error && !selectedTask && (
        <p className="task-error" role="alert">
          {error}
        </p>
      )}

      <div className="task-list" aria-live="polite">
        {isLoading ? (
          <p className="task-list-message">Carregando tarefas...</p>
        ) : tasks.length === 0 ? (
          <div className="task-empty-state">
            <span className="empty-icon">
              <Check size={19} />
            </span>
            <div>
              <h3>Nenhuma tarefa por enquanto</h3>
              <p>Adicione uma tarefa acima para começar a organizar suas atividades.</p>
            </div>
          </div>
        ) : (
          tasks.map((task) => (
            <TaskRow
              key={task.id}
              task={task}
              currentTime={currentTime}
              onUpdate={(operation) => updateTask(task, operation)}
              onDelete={() => void removeTask(task)}
              onOpenDetails={() => setSelectedTask(task)}
              statuses={statuses}
            />
          ))
        )}
      </div>
      {selectedTask && (
        <TaskDetailsDialog
          task={selectedTask}
          tags={tags}
          error={error}
          onOpenAppearance={onOpenAppearance}
          onClose={() => setSelectedTask(null)}
          onSave={async (input) => {
            const saved = await updateTask(selectedTask, () =>
              window.api.tasks.update(selectedTask.id, input)
            )
            if (saved) setSelectedTask(null)
            return saved
          }}
        />
      )}
    </div>
  )
}

function TaskRow({
  task,
  currentTime,
  onUpdate,
  onDelete,
  onOpenDetails,
  statuses
}: {
  task: Task
  currentTime: number
  onUpdate: (operation: () => Promise<Task>) => Promise<boolean>
  onDelete: () => void
  onOpenDetails: () => void
  statuses: TaskStatusDefinition[]
}): React.JSX.Element {
  const statusDefinition = statuses.find((item) => item.name === task.status)
  const isClosed = Boolean(statusDefinition?.isCompleted || statusDefinition?.isCancelled)
  const dueTime = task.dueAt ? new Date(task.dueAt).getTime() : Number.NaN
  const isOverdue = Boolean(task.dueAt && !isClosed && dueTime < currentTime)
  const completedLate = Boolean(
    statusDefinition?.isCompleted &&
    task.completedAt &&
    dueTime < new Date(task.completedAt).getTime()
  )

  function changeStatus(status: TaskStatus): void {
    void onUpdate(() => window.api.tasks.setStatus(task.id, status))
  }

  return (
    <article
      className={`task-row${isClosed ? ' task-row-closed' : ''}${statusDefinition?.isCancelled ? ' task-row-cancelled' : ''}${isOverdue ? ' task-row-overdue' : ''}`}
    >
      <>
        <StatusPicker status={task.status} statuses={statuses} onChange={changeStatus} />
        <div className="task-row-copy">
          <span className="task-title">{task.title}</span>
          <div className="task-row-subtitle">
            {task.startAt && (
              <span className="task-meta-item">Início {formatDateTime(task.startAt)}</span>
            )}
            {task.dueAt && (
              <span
                className={`task-meta-item task-deadline${isOverdue ? ' overdue' : ''}`}
                aria-label={`${completedLate ? 'Concluída fora do prazo' : isOverdue ? 'Prazo vencido' : 'Prazo'}: ${formatDateTime(task.dueAt)}`}
              >
                {isOverdue && <AlertTriangle size={12} aria-hidden="true" />}
                {isOverdue ? 'Vencida' : 'Prazo'}{' '}
                <time className={completedLate ? 'late-date' : undefined} dateTime={task.dueAt}>
                  {formatDateTime(task.dueAt)}
                </time>
              </span>
            )}
            {task.estimatedSeconds !== null && (
              <span className="task-meta-item">
                Estimativa {formatEstimate(task.estimatedSeconds)}
              </span>
            )}
            {task.priority && (
              <span className={`task-priority priority-${task.priority.toLowerCase()}`}>
                <Flag size={11} fill="currentColor" />
                {task.priority}
              </span>
            )}
            {task.tags.map((tag) => (
              <span
                className="task-tag-chip"
                key={tag.id}
                style={{ '--tag-color': tag.color } as React.CSSProperties}
              >
                {tag.name}
              </span>
            ))}
          </div>
        </div>
        <div className="task-actions">
          {isClosed ? (
            <button
              className="task-icon-action"
              type="button"
              aria-label={`Reabrir ${task.title}`}
              title="Reabrir tarefa"
              onClick={() => void onUpdate(() => window.api.tasks.reopen(task.id))}
            >
              <RotateCcw size={15} />
            </button>
          ) : (
            <>
              <button
                className="task-icon-action complete-action"
                type="button"
                aria-label={`Concluir ${task.title}`}
                title="Concluir tarefa"
                onClick={() => void onUpdate(() => window.api.tasks.complete(task.id))}
              >
                <CheckCircle2 size={16} />
              </button>
              <button
                className="task-icon-action"
                type="button"
                aria-label={`Cancelar ${task.title}`}
                title="Cancelar tarefa"
                onClick={() => void onUpdate(() => window.api.tasks.cancel(task.id))}
              >
                <X size={16} />
              </button>
            </>
          )}
          <button
            className="task-icon-action"
            type="button"
            aria-label={`Editar ${task.title}`}
            title="Ver detalhes da tarefa"
            onClick={onOpenDetails}
          >
            <Pencil size={14} />
          </button>
          <button
            className="task-icon-action delete-action"
            type="button"
            aria-label={`Excluir ${task.title}`}
            title="Excluir permanentemente"
            onClick={onDelete}
          >
            <Trash2 size={14} />
          </button>
        </div>
      </>
    </article>
  )
}

function StatusPicker({
  status,
  statuses,
  onChange
}: {
  status: TaskStatus
  statuses: TaskStatusDefinition[]
  onChange: (status: TaskStatus) => void
}): React.JSX.Element {
  const pickerRef = useRef<HTMLDetailsElement>(null)
  useDismissDetailsOnOutsideClick(pickerRef)
  const definition = statuses.find((item) => item.name === status)
  const colorStyle = { '--status-color': definition?.color ?? '#8d909b' } as React.CSSProperties

  return (
    <details ref={pickerRef} className="status-picker">
      <summary
        className={`status-dot-trigger${definition?.isCancelled ? ' status-cancelled' : ''}`}
        style={colorStyle}
        aria-label={`Status: ${status}`}
        title={`Status: ${status}`}
      >
        <i />
      </summary>
      <div className="status-menu" role="menu">
        {statuses.map((item) => (
          <button
            key={item.name}
            className={`status-menu-item${status === item.name ? ' selected' : ''}${item.isCancelled ? ' status-cancelled' : ''}`}
            type="button"
            role="menuitemradio"
            aria-checked={status === item.name}
            style={{ '--status-color': item.color } as React.CSSProperties}
            onClick={(event) => {
              onChange(item.name)
              event.currentTarget.closest('details')?.removeAttribute('open')
            }}
          >
            <i />
            <span>{item.name}</span>
            {status === item.name && <Check size={14} />}
          </button>
        ))}
      </div>
    </details>
  )
}

function TaskDetailsDialog({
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

function PriorityPicker({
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

function DateTimeField({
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

function useDismissDetailsOnOutsideClick(ref: { current: HTMLDetailsElement | null }): void {
  useEffect(() => {
    function handlePointerDown(event: PointerEvent): void {
      const details = ref.current
      if (details?.open && event.target instanceof Node && !details.contains(event.target)) {
        details.open = false
      }
    }

    document.addEventListener('pointerdown', handlePointerDown)
    return () => document.removeEventListener('pointerdown', handlePointerDown)
  }, [ref])
}

function getPresetDate(preset: string, field: 'start' | 'due'): string {
  let date = new Date()
  date.setSeconds(0, 0)
  const workHour = field === 'start' ? 9 : 17
  const setWorkTime = (): void => {
    date.setHours(workHour, 0, 0, 0)
  }

  switch (preset) {
    case 'today':
      if (field === 'start') {
        date.setMinutes(Math.ceil(date.getMinutes() / 15) * 15)
      } else {
        setWorkTime()
        if (date.getTime() <= Date.now()) date.setTime(Date.now() + 60 * 60 * 1000)
      }
      break
    case 'later':
      date.setTime(Date.now() + 60 * 60 * 1000)
      break
    case 'tomorrow':
      date.setDate(date.getDate() + 1)
      setWorkTime()
      break
    case 'weekend':
      date.setDate(date.getDate() + (date.getDay() === 0 ? 0 : (6 - date.getDay() + 7) % 7))
      setWorkTime()
      break
    case 'nextWeek':
      date.setDate(date.getDate() + ((8 - date.getDay()) % 7 || 7))
      setWorkTime()
      break
    case 'nextWeekend':
      date.setDate(date.getDate() + ((6 - date.getDay() + 7) % 7) + (date.getDay() === 0 ? 0 : 7))
      setWorkTime()
      break
    case 'twoWeeks':
      date.setDate(date.getDate() + 14)
      setWorkTime()
      break
    case 'fourWeeks':
      date.setDate(date.getDate() + 28)
      setWorkTime()
      break
  }
  if (date.getTime() <= Date.now()) {
    date = new Date(Date.now() + (field === 'start' ? 15 : 60) * 60 * 1000)
    date.setSeconds(0, 0)
  }
  return dateToLocalInputValue(date)
}

function dateToLocalInputValue(date: Date): string {
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
  return localDate.toISOString().slice(0, 16)
}

function toLocalDateTime(value: string | null): string {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset())
  return date.toISOString().slice(0, 16)
}

function toIsoDateTime(value: string): string | null {
  return value ? new Date(value).toISOString() : null
}

function formatDateTime(value: string): string {
  return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(
    new Date(value)
  )
}

function parseDuration(value: string): number | null {
  const text = value.trim()
  if (!text) return null
  const tokens = /(\d+)\s*(d|h|m|s)/gi
  const multipliers: Record<string, number> = { d: 86400, h: 3600, m: 60, s: 1 }
  const units = new Set<string>()
  let seconds = 0
  let cursor = 0

  for (const match of text.matchAll(tokens)) {
    const index = match.index ?? 0
    if (text.slice(cursor, index).trim()) throw new Error('Use formatos como 1d 1h 20m 5s.')
    const unit = match[2].toLowerCase()
    if (units.has(unit)) throw new Error('Informe cada unidade de tempo apenas uma vez.')
    units.add(unit)
    seconds += Number(match[1]) * multipliers[unit]
    if (!Number.isSafeInteger(seconds)) throw new Error('A estimativa informada é muito grande.')
    cursor = index + match[0].length
  }

  if (!units.size || text.slice(cursor).trim()) {
    throw new Error('Use formatos como 1d 1h 20m 5s.')
  }
  return seconds
}

function formatEstimate(totalSeconds: number | null): string {
  if (totalSeconds === null) return ''
  const values = [
    { unit: 'd', seconds: 86400 },
    { unit: 'h', seconds: 3600 },
    { unit: 'm', seconds: 60 },
    { unit: 's', seconds: 1 }
  ]
  let remaining = totalSeconds
  const parts: string[] = []
  for (const { unit, seconds } of values) {
    const count = Math.floor(remaining / seconds)
    if (count > 0) parts.push(`${count}${unit}`)
    remaining %= seconds
  }
  return parts.length ? parts.join(' ') : '0s'
}

function AppearancePage({
  theme,
  onSelectTheme,
  storageError
}: {
  theme: Theme
  onSelectTheme: (theme: Theme) => void
  storageError: boolean
}): React.JSX.Element {
  return (
    <section className="page-section settings-page" aria-labelledby="page-title">
      <div className="page-heading">
        <div>
          <p className="eyebrow">PREFERÊNCIAS</p>
          <h1 id="page-title">Aparência</h1>
          <p className="page-description">
            Ajuste a interface para ficar confortável no seu dia a dia.
          </p>
        </div>
      </div>

      <div className="settings-card">
        <div className="setting-heading">
          <div className="setting-icon">
            <Sun size={17} />
          </div>
          <div>
            <h2>Tema</h2>
            <p>Escolha como o GuiL aparece neste dispositivo.</p>
          </div>
        </div>
        <div className="theme-options" role="group" aria-label="Tema da interface">
          <ThemeOption theme="dark" selected={theme === 'dark'} onSelect={onSelectTheme} />
          <ThemeOption theme="light" selected={theme === 'light'} onSelect={onSelectTheme} />
        </div>
        <p className={`setting-feedback${storageError ? ' error' : ''}`} role="status">
          {storageError
            ? 'Não foi possível salvar sua preferência. Ela pode não ser mantida ao reiniciar o aplicativo.'
            : 'Sua preferência é salva neste dispositivo.'}
        </p>
      </div>
      <StatusSettings />
      <TagSettings />
    </section>
  )
}

function StatusSettings(): React.JSX.Element {
  const [statuses, setStatuses] = useState<TaskStatusDefinition[]>([])
  const [name, setName] = useState('')
  const [color, setColor] = useState('#8b7cf6')
  const [error, setError] = useState('')
  useEffect(() => {
    window.api.statuses
      .list()
      .then(setStatuses)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Falha ao carregar status.'))
  }, [])
  async function save(
    input: {
      name: string
      color: string
      position?: number
      isInitial?: boolean
      isCompleted?: boolean
      isCancelled?: boolean
    },
    previous?: string
  ): Promise<void> {
    try {
      setStatuses(await window.api.statuses.save(input, previous))
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível salvar o status.')
    }
  }
  async function remove(item: TaskStatusDefinition): Promise<void> {
    const replacement = statuses.find((other) => other.name !== item.name)?.name
    if (!replacement) return
    if (
      !window.confirm(
        `Excluir o status “${item.name}”? As tarefas associadas serão mantidas e movidas para “${replacement}”.`
      )
    )
      return
    try {
      setStatuses(await window.api.statuses.delete(item.name, replacement))
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível excluir o status.')
    }
  }
  async function reset(): Promise<void> {
    if (
      !window.confirm(
        'Restaurar os status padr\u00e3o? Status personalizados comuns ir\u00e3o para Pendente; status personalizados de conclus\u00e3o ou cancelamento ser\u00e3o mapeados para os equivalentes padr\u00e3o. Tarefas e demais dados ser\u00e3o mantidos.'
      )
    )
      return
    try {
      setStatuses(await window.api.statuses.reset())
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'N\u00e3o foi poss\u00edvel restaurar os status.')
    }
  }
  return (
    <div className="settings-card status-settings">
      <div className="status-settings-header">
        <div className="setting-heading">
          <div className="setting-icon">
            <Layers3 size={17} />
          </div>
          <div>
            <h2>Status das tarefas</h2>
            <p>Personalize nomes, cores, ordem e as funções especiais.</p>
          </div>
        </div>
        <Button
          variant="outline"
          className="status-reset-button"
          type="button"
          onClick={() => void reset()}
        >
          <RotateCcw size={13} /> Restaurar padrões
        </Button>
      </div>
      {statuses.map((item, index) => (
        <div className="status-setting-row" key={item.name}>
          <Input
            aria-label={`Nome do status ${item.name}`}
            maxLength={40}
            defaultValue={item.name}
            onBlur={(e) => {
              if (e.target.value.trim() !== item.name)
                void save({ ...item, name: e.target.value.trim() }, item.name)
            }}
          />
          <ColorPicker
            label={`Cor de ${item.name}`}
            value={item.color}
            onChange={(color) => void save({ ...item, color }, item.name)}
          />
          <SelectPicker
            label={`Função de ${item.name}`}
            value={
              item.isInitial
                ? 'initial'
                : item.isCompleted
                  ? 'completed'
                  : item.isCancelled
                    ? 'cancelled'
                    : 'normal'
            }
            onChange={(next) =>
              void save(
                {
                  ...item,
                  isInitial: next === 'initial',
                  isCompleted: next === 'completed',
                  isCancelled: next === 'cancelled'
                },
                item.name
              )
            }
            options={[
              { value: 'normal', label: 'Normal' },
              { value: 'initial', label: 'Inicial' },
              { value: 'completed', label: 'Conclusão' },
              { value: 'cancelled', label: 'Cancelamento' }
            ]}
          />
          <Button
            variant="ghost"
            className="settings-icon-button"
            type="button"
            aria-label={`Mover ${item.name} para cima`}
            title="Mover para cima"
            disabled={index === 0}
            onClick={() => void save({ ...item, position: index - 1 }, item.name)}
          >
            <ArrowUp size={14} />
          </Button>
          <Button
            variant="ghost"
            className="settings-icon-button"
            type="button"
            aria-label={`Mover ${item.name} para baixo`}
            title="Mover para baixo"
            disabled={index === statuses.length - 1}
            onClick={() => void save({ ...item, position: index + 1 }, item.name)}
          >
            <ArrowDown size={14} />
          </Button>
          <Button
            variant="destructive"
            className="settings-icon-button"
            type="button"
            aria-label={`Excluir status ${item.name}`}
            title="Excluir status"
            disabled={item.isInitial || item.isCompleted || item.isCancelled}
            onClick={() => void remove(item)}
          >
            <Trash2 size={14} />
          </Button>
        </div>
      ))}
      <form
        className="status-create-row"
        onSubmit={(e) => {
          e.preventDefault()
          void save({ name, color, position: statuses.length }).then(() => setName(''))
        }}
      >
        <Input
          aria-label="Nome do novo status"
          placeholder="Novo status"
          maxLength={40}
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
        <ColorPicker label="Cor do novo status" value={color} onChange={setColor} />
        <Button variant="primary" className="settings-add-button" type="submit">
          <CirclePlus size={14} /> Adicionar
        </Button>
      </form>
      {error && (
        <p className="task-error" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}

function TagSettings(): React.JSX.Element {
  const [tags, setTags] = useState<Tag[]>([])
  const [name, setName] = useState('')
  const [color, setColor] = useState('#5a9ee8')
  const [error, setError] = useState('')
  useEffect(() => {
    window.api.tags
      .list()
      .then(setTags)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Falha ao carregar tags.'))
  }, [])
  async function save(input: TagInput, id?: string): Promise<void> {
    try {
      setTags(await window.api.tags.save(input, id))
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível salvar a tag.')
    }
  }
  async function remove(tag: Tag): Promise<void> {
    if (!window.confirm(`Excluir a tag “${tag.name}”? Ela será removida das tarefas associadas.`))
      return
    try {
      setTags(await window.api.tags.delete(tag.id))
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível excluir a tag.')
    }
  }
  return (
    <div className="settings-card status-settings tag-settings">
      <div className="setting-heading">
        <div className="setting-icon">
          <TagIcon size={17} />
        </div>
        <div>
          <h2>Tags</h2>
          <p>Crie tags reutilizáveis para organizar as tarefas.</p>
        </div>
      </div>
      {tags.map((tag) => (
        <div className="status-setting-row" key={tag.id}>
          <Input
            aria-label={`Nome da tag ${tag.name}`}
            maxLength={40}
            defaultValue={tag.name}
            onBlur={(e) => {
              if (e.target.value.trim() !== tag.name)
                void save({ name: e.target.value.trim(), color: tag.color }, tag.id)
            }}
          />
          <ColorPicker
            label={`Cor da tag ${tag.name}`}
            value={tag.color}
            onChange={(color) => void save({ name: tag.name, color }, tag.id)}
          />
          <Button
            variant="destructive"
            className="settings-icon-button"
            type="button"
            aria-label={`Excluir tag ${tag.name}`}
            title="Excluir tag"
            onClick={() => void remove(tag)}
          >
            <Trash2 size={14} />
          </Button>
        </div>
      ))}
      <form
        className="status-create-row"
        onSubmit={(e) => {
          e.preventDefault()
          void save({ name, color }).then(() => setName(''))
        }}
      >
        <Input
          aria-label="Nome da nova tag"
          placeholder="Nova tag"
          maxLength={40}
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
        <ColorPicker label="Cor da nova tag" value={color} onChange={setColor} />
        <Button variant="primary" className="settings-add-button" type="submit">
          <CirclePlus size={14} /> Adicionar
        </Button>
      </form>
      {error && (
        <p className="task-error" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}

function ThemeOption({
  theme,
  selected,
  onSelect
}: {
  theme: Theme
  selected: boolean
  onSelect: (theme: Theme) => void
}): React.JSX.Element {
  const isDark = theme === 'dark'
  return (
    <button
      className={`theme-option${selected ? ' selected' : ''}`}
      type="button"
      aria-pressed={selected}
      onClick={() => onSelect(theme)}
    >
      <span
        className={`theme-preview ${isDark ? 'preview-dark' : 'preview-light'}`}
        aria-hidden="true"
      >
        <span className="preview-sidebar" />
        <span className="preview-content">
          <i />
          <i />
          <i />
        </span>
      </span>
      <span className="theme-option-label">
        {isDark ? <Moon size={15} /> : <Sun size={15} />}
        {isDark ? 'Escuro' : 'Claro'}
      </span>
      {selected && (
        <span className="selected-indicator">
          <Check size={12} />
        </span>
      )}
    </button>
  )
}

export default App
