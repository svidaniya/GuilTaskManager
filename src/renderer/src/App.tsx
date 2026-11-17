import { useEffect, useState } from 'react'
import {
  ArrowUpRight,
  Check,
  CheckCircle2,
  CirclePlus,
  Layers3,
  ListTodo,
  Moon,
  Pencil,
  RotateCcw,
  Settings2,
  Sun,
  Trash2,
  X
} from 'lucide-react'
import type { Task, TaskPriority, TaskStatus, UpdateTaskInput } from '../../shared/task'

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

      <TaskWorkspace />
    </section>
  )
}

function TaskWorkspace(): React.JSX.Element {
  const [tasks, setTasks] = useState<Task[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [newTitle, setNewTitle] = useState('')
  const [error, setError] = useState('')
  const [selectedTask, setSelectedTask] = useState<Task | null>(null)

  useEffect(() => {
    let ignore = false
    window.api.tasks
      .list()
      .then((loadedTasks) => {
        if (ignore) return
        setTasks(loadedTasks)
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
        <input
          aria-label="Título da nova tarefa"
          maxLength={500}
          placeholder="Adicionar uma tarefa..."
          required
          value={newTitle}
          onChange={(event) => setNewTitle(event.target.value)}
        />
        <button className="create-task-button" type="submit" disabled={!newTitle.trim()}>
          Adicionar
        </button>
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
              onUpdate={(operation) => updateTask(task, operation)}
              onDelete={() => void removeTask(task)}
              onOpenDetails={() => setSelectedTask(task)}
            />
          ))
        )}
      </div>
      {selectedTask && (
        <TaskDetailsDialog
          task={selectedTask}
          error={error}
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
  onUpdate,
  onDelete,
  onOpenDetails
}: {
  task: Task
  onUpdate: (operation: () => Promise<Task>) => Promise<boolean>
  onDelete: () => void
  onOpenDetails: () => void
}): React.JSX.Element {
  const isClosed = task.status === 'Concluída' || task.status === 'Cancelada'

  function changeStatus(status: TaskStatus): void {
    void onUpdate(() => window.api.tasks.setStatus(task.id, status))
  }

  return (
    <article className={`task-row${isClosed ? ' task-row-closed' : ''}`}>
      <>
          <div
            className={`task-status-dot status-${task.status.toLowerCase().replaceAll(' ', '-')}`}
          />
          <div className="task-row-copy">
            <span className="task-title">{task.title}</span>
            <span className="task-row-subtitle">
              <span
                className={`task-status-label status-label-${task.status.toLowerCase().replaceAll(' ', '-')}`}
              >
                {task.status}
              </span>
              {task.startAt && <span className="task-meta-item">Início {formatDateTime(task.startAt)}</span>}
              {task.dueAt && <span className="task-meta-item">Prazo {formatDateTime(task.dueAt)}</span>}
              {task.estimatedMinutes !== null && (
                <span className="task-meta-item">Estimativa {formatEstimate(task.estimatedMinutes)}</span>
              )}
              <span className={`task-priority priority-${task.priority.toLowerCase()}`}>
                {task.priority}
              </span>
            </span>
          </div>
          {!isClosed && (
            <select
              aria-label={`Alterar status de ${task.title}`}
              className="task-status-select"
              value={task.status}
              onChange={(event) => changeStatus(event.target.value as TaskStatus)}
            >
              <option value="Pendente">Pendente</option>
              <option value="Em andamento">Em andamento</option>
              <option value="Pausada">Pausada</option>
            </select>
          )}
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

function TaskDetailsDialog({
  task,
  error,
  onClose,
  onSave
}: {
  task: Task
  error: string
  onClose: () => void
  onSave: (input: UpdateTaskInput) => Promise<boolean>
}): React.JSX.Element {
  const [title, setTitle] = useState(task.title)
  const [description, setDescription] = useState(task.description)
  const [startAt, setStartAt] = useState(toLocalDateTime(task.startAt))
  const [dueAt, setDueAt] = useState(toLocalDateTime(task.dueAt))
  const [hours, setHours] = useState(
    task.estimatedMinutes === null ? '' : String(Math.floor(task.estimatedMinutes / 60))
  )
  const [minutes, setMinutes] = useState(
    task.estimatedMinutes === null ? '' : String(task.estimatedMinutes % 60)
  )
  const [priority, setPriority] = useState<TaskPriority>(task.priority)
  const [isSaving, setIsSaving] = useState(false)

  async function submit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    const hasEstimate = hours !== '' || minutes !== ''
    const estimatedMinutes = hasEstimate ? Number(hours || 0) * 60 + Number(minutes || 0) : null
    setIsSaving(true)
    try {
      await onSave({
        title,
        description,
        startAt: toIsoDateTime(startAt),
        dueAt: toIsoDateTime(dueAt),
        estimatedMinutes,
        priority
      })
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div className="dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="task-dialog" role="dialog" aria-modal="true" aria-labelledby="task-dialog-title">
        <header className="task-dialog-header">
          <div>
            <p className="eyebrow">DETALHES DA TAREFA</p>
            <h2 id="task-dialog-title">Editar tarefa</h2>
          </div>
          <button className="task-icon-action" type="button" aria-label="Fechar detalhes" onClick={onClose}>
            <X size={17} />
          </button>
        </header>
        <form className="task-details-form" onSubmit={submit}>
          <label className="form-field full-field">
            <span>Título</span>
            <input autoFocus maxLength={500} required value={title} onChange={(event) => setTitle(event.target.value)} />
          </label>
          <label className="form-field full-field">
            <span>Descrição <small>Opcional</small></span>
            <textarea
              maxLength={10000}
              rows={4}
              placeholder="Adicione contexto ou informações úteis..."
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </label>
          <label className="form-field">
            <span>Data e hora de início <small>Opcional</small></span>
            <input type="datetime-local" value={startAt} onChange={(event) => setStartAt(event.target.value)} />
          </label>
          <label className="form-field">
            <span>Data e hora limite <small>Opcional</small></span>
            <input type="datetime-local" value={dueAt} onChange={(event) => setDueAt(event.target.value)} />
          </label>
          <fieldset className="form-field estimate-field">
            <legend>Estimativa de duração <small>Opcional</small></legend>
            <p>Tempo previsto para realizar a tarefa, independente das datas.</p>
            <div className="estimate-inputs">
              <label><input aria-label="Horas estimadas" type="number" min="0" step="1" value={hours} onChange={(event) => setHours(event.target.value)} /><span>horas</span></label>
              <label><input aria-label="Minutos estimados" type="number" min="0" max="59" step="1" value={minutes} onChange={(event) => setMinutes(event.target.value)} /><span>minutos</span></label>
            </div>
          </fieldset>
          <label className="form-field priority-field">
            <span>Prioridade</span>
            <select value={priority} onChange={(event) => setPriority(event.target.value as TaskPriority)}>
              <option value="Urgente">Urgente</option>
              <option value="Alta">Alta</option>
              <option value="Normal">Normal</option>
              <option value="Baixa">Baixa</option>
            </select>
          </label>
          {error && <p className="task-error dialog-error" role="alert">{error}</p>}
          <footer className="task-dialog-footer">
            <button className="dialog-cancel" type="button" onClick={onClose}>Cancelar</button>
            <button className="dialog-save" type="submit" disabled={isSaving}>
              {isSaving ? 'Salvando...' : 'Salvar alterações'}
            </button>
          </footer>
        </form>
      </section>
    </div>
  )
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

function formatEstimate(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  if (!hours) return `${minutes} min`
  if (!minutes) return `${hours} h`
  return `${hours} h ${minutes} min`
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
    </section>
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
