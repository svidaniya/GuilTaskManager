import { MAX_TASK_TITLE_LENGTH, MAX_TEMPLATE_NAME_LENGTH } from '../../../../shared/config'
import { data as apiData } from '../../api/data'
import { usePreferences, usePriorityLabel } from '../settings/preferencesContext'
import { createPortal } from 'react-dom'
import { useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  BookmarkPlus,
  Flag,
  Pencil,
  Plus,
  Trash2,
  X
} from 'lucide-react'
import { ConfirmationDialog } from '../../components/ConfirmationDialog'
import { Modal } from '../../components/Modal'
import { playUiSound } from '../../components/uiSounds'
import type {
  Task,
  TaskPriority,
  TaskStatusDefinition,
  Tag,
  TimeSession,
  TimeTrackerState,
  UpdateTaskInput,
  SaveTaskTemplateInput
} from '../../../../shared/task'
import {
  AdaptivePopover,
  Button,
  Checkbox,
  ContentSection,
  DateTimePicker,
  Input,
  TagMultiSelect
} from '../../components/ui'
import { MarkdownDescription, MarkdownPreview } from './MarkdownDescription'
import { normalizeTaskDescription } from './markdown'
import {
  formatEstimate,
  formatDateTime,
  getTaskDateQuickOptions,
  isDueToday,
  parseDuration,
  toIsoDateTime,
  toLocalDateTime
} from './taskUtils'
import { TimeTrackerControl } from './TimeTrackerControl'

const TIME_SESSION_PAGE_SIZE = 8

export function TaskDetailsDialog({
  task,
  statuses,
  tags,
  error,
  onOpenAppearance,
  onRefresh,
  onClose,
  onSave,
  onSaveAsTemplate,
  trackerActive,
  trackerStartedAt,
  trackedSeconds,
  currentTime,
  onTrackerToggle,
  trackerDisabled,
  trackerUnavailable,
  trackerRunning,
  onTimeMutation
}: {
  task: Task
  statuses: TaskStatusDefinition[]
  tags: Tag[]
  error: string
  onOpenAppearance: () => void
  onRefresh: () => Promise<void>
  onClose: () => void
  onSave: (input: UpdateTaskInput) => Promise<boolean>
  onSaveAsTemplate: (input: SaveTaskTemplateInput) => Promise<void>
  trackerActive: boolean
  trackerStartedAt: string | null
  trackedSeconds: number
  currentTime: number
  onTrackerToggle: (taskId: string, active: boolean) => void
  trackerDisabled: boolean
  trackerUnavailable: boolean
  trackerRunning: boolean
  onTimeMutation: (operation: () => Promise<TimeTrackerState>) => Promise<void>
}): React.JSX.Element {
  const { preferences } = usePreferences()
  const priorityLabel = usePriorityLabel()
  const taskStatus = statuses.find((item) => item.name === task.status)
  const isClosed = Boolean(taskStatus?.isCompleted || taskStatus?.isCancelled)
  const isOverdue = Boolean(task.dueAt && !isClosed && Date.parse(task.dueAt) < currentTime)
  const dueToday = Boolean(task.dueAt && !isClosed && isDueToday(task.dueAt, currentTime))
  const humanDateOptions = {
    enabled: preferences.humanDateLabels,
    range: preferences.humanDateRange
  }
  const [title, setTitle] = useState(task.title)
  const [isEditing, setIsEditing] = useState(false)
  const [description, setDescription] = useState(() => normalizeTaskDescription(task.description))
  const [showTemplateSave, setShowTemplateSave] = useState(false)
  const [templateName, setTemplateName] = useState(task.title)
  const [templateSaveBusy, setTemplateSaveBusy] = useState(false)
  const [templateSaveError, setTemplateSaveError] = useState('')
  const [templateSaved, setTemplateSaved] = useState(false)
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
  const [sessions, setSessions] = useState<TimeSession[]>([])
  const [sessionStart, setSessionStart] = useState('')
  const [sessionEnd, setSessionEnd] = useState('')
  const [sessionDuration, setSessionDuration] = useState('')
  const [editingSession, setEditingSession] = useState<TimeSession | null>(null)
  const [sessionError, setSessionError] = useState('')
  const [sessionBusy, setSessionBusy] = useState(false)
  const [pendingSessionDelete, setPendingSessionDelete] = useState<TimeSession | null>(null)
  const [sessionPage, setSessionPage] = useState(1)
  const previousTaskIdRef = useRef(task.id)
  const sessionPageCount = Math.max(1, Math.ceil(sessions.length / TIME_SESSION_PAGE_SIZE))
  const currentSessionPage = Math.min(sessionPage, sessionPageCount)
  const visibleSessions = sessions.slice(
    (currentSessionPage - 1) * TIME_SESSION_PAGE_SIZE,
    currentSessionPage * TIME_SESSION_PAGE_SIZE
  )

  async function refreshSessions(): Promise<void> {
    const loadedSessions = await apiData.tracker.sessions.list(task.id)
    setSessions(loadedSessions)
    setSessionPage((page) =>
      Math.min(page, Math.max(1, Math.ceil(loadedSessions.length / TIME_SESSION_PAGE_SIZE)))
    )
  }
  useEffect(() => {
    let cancelled = false
    const taskChanged = previousTaskIdRef.current !== task.id
    previousTaskIdRef.current = task.id
    apiData.tracker.sessions
      .list(task.id)
      .then((loadedSessions) => {
        if (!cancelled) {
          setSessions(loadedSessions)
          if (taskChanged) setSessionPage(1)
        }
      })
      .catch((loadError: unknown) => {
        if (!cancelled)
          setSessionError(
            loadError instanceof Error
              ? loadError.message
              : 'Não foi possível carregar o histórico.'
          )
      })
    return () => {
      cancelled = true
    }
  }, [task.id, trackerActive, trackerStartedAt])

  function updateSessionDuration(start: string, end: string): void {
    if (!start || !end) return
    const seconds = Math.round((new Date(end).getTime() - new Date(start).getTime()) / 1000)
    setSessionDuration(seconds > 0 ? formatEstimate(seconds) : '')
  }

  function beginSessionEdit(session: TimeSession): void {
    const start = toLocalDateTime(session.startedAt)
    const end = toLocalDateTime(session.endedAt)
    setEditingSession(session)
    setSessionStart(start)
    setSessionEnd(end)
    setSessionDuration(formatEstimate(session.durationSeconds))
    setSessionError('')
  }

  async function saveSession(): Promise<void> {
    let durationSeconds: number | null
    try {
      durationSeconds = parseDuration(sessionDuration)
    } catch (error) {
      setSessionError(error instanceof Error ? error.message : 'Duração inválida.')
      return
    }
    if (!sessionStart || !sessionEnd) {
      setSessionError('Informe o início e o término da sessão.')
      return
    }
    if (!durationSeconds || !Number.isSafeInteger(durationSeconds)) {
      setSessionError('Informe uma duração maior que zero.')
      return
    }
    const startMs = new Date(sessionStart).getTime()
    const endMs = new Date(sessionEnd).getTime()
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
      setSessionError('O término deve ser posterior ao início.')
      return
    }
    const expectedEnd = startMs + durationSeconds * 1000
    if (Math.abs(endMs - expectedEnd) > 60000) {
      setSessionError('A duração deve corresponder ao intervalo entre início e término.')
      return
    }
    setSessionBusy(true)
    try {
      const wasEditing = Boolean(editingSession)
      const input = { startedAt: toIsoDateTime(sessionStart)!, endedAt: toIsoDateTime(sessionEnd)! }
      await onTimeMutation(() =>
        editingSession
          ? apiData.tracker.sessions.update(editingSession.id, input)
          : apiData.tracker.sessions.create(task.id, input)
      )
      await refreshSessions()
      if (!wasEditing) setSessionPage(1)
      setEditingSession(null)
      setSessionStart('')
      setSessionEnd('')
      setSessionDuration('')
      setSessionError('')
    } catch (error) {
      setSessionError(error instanceof Error ? error.message : 'Não foi possível salvar a sessão.')
    } finally {
      setSessionBusy(false)
    }
  }

  async function removeSession(session: TimeSession): Promise<void> {
    setSessionBusy(true)
    try {
      await onTimeMutation(() => apiData.tracker.sessions.delete(session.id))
      await refreshSessions()
      if (editingSession?.id === session.id) setEditingSession(null)
      setSessionError('')
    } catch (error) {
      setSessionError(error instanceof Error ? error.message : 'Não foi possível excluir a sessão.')
    } finally {
      setSessionBusy(false)
    }
  }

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

  async function saveAsTemplate(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    setTemplateSaveBusy(true)
    setTemplateSaveError('')
    try {
      await onSaveAsTemplate({
        name: templateName,
        content: {
          title,
          description,
          estimatedSeconds: parseDuration(estimate),
          priority,
          tagIds: selectedTagIds,
          startScheduleMode: null,
          startDayOffset: null,
          startFixedTime: null,
          startElapsedMinutes: null,
          dueScheduleMode: null,
          dueDayOffset: null,
          dueFixedTime: null,
          dueElapsedMinutes: null,
          subtasks: task.subtasks.map((subtask) => ({ title: subtask.title }))
        }
      })
      setTemplateSaved(true)
    } catch (cause) {
      setTemplateSaveError(
        cause instanceof Error ? cause.message : 'Não foi possível salvar o modelo.'
      )
    } finally {
      setTemplateSaveBusy(false)
    }
  }

  async function addSubtask(): Promise<void> {
    if (!newSubtaskTitle.trim()) return
    setSubtaskBusy(true)
    try {
      await apiData.tasks.create({ title: newSubtaskTitle, parentTaskId: task.id })
      playUiSound('newTask')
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

  return createPortal(
    <div
      className="dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section
        className={`task-dialog p-3${isEditing ? '' : ' task-dialog-reading'}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="task-dialog-title"
      >
        <header className="task-dialog-header">
          <div>
            <p className="eyebrow">DETALHES DA TAREFA</p>
            <h2 id="task-dialog-title">{isEditing ? 'Editar tarefa' : 'Visualizar tarefa'}</h2>
          </div>
          <div className="task-dialog-header-actions">
            {!isEditing && (
              <Button variant="secondary" type="button" onClick={() => setIsEditing(true)}>
                <Pencil size={14} />
                Editar
              </Button>
            )}
            <Button
              variant="ghost"
              type="button"
              iconOnly
              aria-label="Salvar tarefa como modelo"
              title="Salvar como modelo"
              onClick={() => {
                setTemplateName(title)
                setTemplateSaveError('')
                setTemplateSaved(false)
                setShowTemplateSave(true)
              }}
            >
              <BookmarkPlus size={16} />
            </Button>
            <button
              className="task-icon-action"
              type="button"
              aria-label="Fechar detalhes"
              onClick={onClose}
            >
              <X size={17} />
            </button>
          </div>
        </header>
        {isEditing && (
        <form className="task-details-form" onSubmit={submit}>
          <ContentSection
            title="Informações gerais"
            className="form-field full-field task-form-section task-description-section"
          >
            <label className="form-field">
              <span>Título</span>
              <Input
                autoFocus
                maxLength={MAX_TASK_TITLE_LENGTH}
                required
                value={title}
                onChange={(event) => setTitle(event.target.value)}
              />
            </label>
            <div className="form-field mt-4">
              <span>
                Descrição <small>Opcional</small>
              </span>
              <MarkdownDescription value={description} onChange={setDescription} />
            </div>
          </ContentSection>
          <ContentSection
            collapsible
            defaultCollapsed
            title="Data e tempo"
            className="form-field full-field task-form-section"
          >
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
          <ContentSection
            collapsible
            defaultCollapsed
            title="Marcadores"
            className="form-field full-field task-form-section"
          >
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
                    role="checkbox"
                    aria-checked={completed}
                    aria-label={`${completed ? 'Reabrir' : 'Concluir'} ${subtask.title}`}
                    disabled={subtaskBusy}
                    onClick={() =>
                      void mutateSubtask(() =>
                        completed
                          ? apiData.tasks.reopen(subtask.id)
                          : apiData.tasks.complete(subtask.id)
                      )
                    }
                  >
                    {completed && <Check size={12} />}
                  </button>
                  <Input
                    aria-label="Nome da subtarefa"
                    defaultValue={subtask.title}
                    maxLength={MAX_TASK_TITLE_LENGTH}
                    onBlur={(event) => {
                      const title = event.target.value.trim()
                      if (title && title !== subtask.title)
                        void mutateSubtask(() => apiData.tasks.update(subtask.id, { title }))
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
                    data-sound="delete"
                    aria-label={`Excluir ${subtask.title}`}
                    disabled={subtaskBusy}
                    onClick={() => void mutateSubtask(() => apiData.tasks.delete(subtask.id))}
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
                maxLength={MAX_TASK_TITLE_LENGTH}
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
                data-sound="dedicated"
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
            <div className={`task-tracker-summary${trackerActive ? ' is-running' : ''}`}>
              <div className="task-tracker-summary-heading">
                <span className="task-tracker-total-label">TEMPO RASTREADO</span>
                <span className="task-tracker-state">
                  {trackerActive ? 'Em andamento' : 'Pausado'}
                </span>
              </div>
              <div className="task-dialog-tracker">
                <TimeTrackerControl
                  taskId={task.id}
                  taskTitle={task.title}
                  active={trackerActive}
                  startedAt={trackerStartedAt}
                  totalSeconds={trackedSeconds}
                  currentTime={currentTime}
                  onToggle={onTrackerToggle}
                  disabled={
                    trackerDisabled || sessionBusy || (trackerUnavailable && !trackerActive)
                  }
                  onReset={async () => {
                    setSessionBusy(true)
                    try {
                      await onTimeMutation(() => apiData.tracker.reset(task.id))
                      await refreshSessions()
                      setSessionPage(1)
                      setEditingSession(null)
                      setSessionStart('')
                      setSessionEnd('')
                      setSessionDuration('')
                      setSessionError('')
                    } catch (resetError) {
                      setSessionError(
                        resetError instanceof Error
                          ? resetError.message
                          : 'Não foi possível reiniciar o rastreamento.'
                      )
                    } finally {
                      setSessionBusy(false)
                    }
                  }}
                />
              </div>
            </div>
            <div className="time-comparison mt-5">
              <div>
                <span>Tempo estimado</span>
                <strong>
                  {task.estimatedSeconds === null
                    ? 'Sem estimativa'
                    : formatEstimate(task.estimatedSeconds)}
                </strong>
              </div>
              <div>
                <span>Tempo real</span>
                <strong>
                  {formatEstimate(
                    trackedSeconds +
                      (trackerActive && trackerStartedAt
                        ? Math.max(
                            0,
                            Math.floor((currentTime - new Date(trackerStartedAt).getTime()) / 1000)
                          )
                        : 0)
                  )}
                </strong>
              </div>
            </div>
            <div className="time-session-form">
              <h3>{editingSession ? 'Editar sessão' : 'Adicionar sessão manual'}</h3>
              <div className="time-session-fields">
                <label className="form-field">
                  <span>Início</span>
                  <DateTimePicker
                    label="Início da sessão"
                    value={sessionStart}
                    onChange={(value) => {
                      setSessionStart(value)
                      updateSessionDuration(value, sessionEnd)
                    }}
                  />
                </label>
                <label className="form-field">
                  <span>Término</span>
                  <DateTimePicker
                    label="Término da sessão"
                    value={sessionEnd}
                    onChange={(value) => {
                      setSessionEnd(value)
                      updateSessionDuration(sessionStart, value)
                    }}
                  />
                </label>
                <label className="form-field">
                  <span>Duração</span>
                  <Input
                    className="duration-input"
                    aria-label="Duração da sessão"
                    placeholder="Ex.: 1h 20m"
                    value={sessionDuration}
                    onChange={(event) => setSessionDuration(event.target.value)}
                  />
                </label>
              </div>
              <div className="time-session-form-actions">
                {editingSession && (
                  <Button variant="ghost" type="button" onClick={() => setEditingSession(null)}>
                    Cancelar edição
                  </Button>
                )}
                <Button
                  variant="secondary"
                  type="button"
                  data-sound="confirm"
                  disabled={
                    sessionBusy ||
                    trackerRunning ||
                    !sessionStart ||
                    !sessionEnd ||
                    !sessionDuration.trim()
                  }
                  onClick={() => void saveSession()}
                >
                  <Plus size={13} />
                  {editingSession ? 'Salvar sessão' : 'Adicionar sessão'}
                </Button>
              </div>
              {sessionError && (
                <span className="field-error" role="alert">
                  {sessionError}
                </span>
              )}
            </div>
            <div className="time-session-history">
              <h3>Histórico de sessões</h3>
              {sessions.length === 0 ? (
                <p className="time-session-empty">Nenhuma sessão registrada.</p>
              ) : (
                <>
                  <div className="time-session-list-header">
                    <span>Início</span>
                    <span>Término</span>
                    <span>Duração</span>
                    <span className="sr-only">Ações</span>
                  </div>
                  {visibleSessions.map((session) => (
                    <div className="time-session-row" key={session.id}>
                      <time dateTime={session.startedAt}>
                        {formatDateTime(session.startedAt, humanDateOptions)}
                      </time>
                      <time dateTime={session.endedAt}>
                        {formatDateTime(session.endedAt, humanDateOptions)}
                      </time>
                      <strong>{formatEstimate(session.durationSeconds)}</strong>
                      <span className="time-session-actions">
                        <Button
                          variant="ghost"
                          type="button"
                          aria-label="Editar sessão"
                          disabled={sessionBusy || trackerRunning}
                          onClick={() => beginSessionEdit(session)}
                        >
                          <Pencil size={13} />
                        </Button>
                        <Button
                          variant="ghost"
                          type="button"
                          aria-label="Excluir sessão"
                          disabled={sessionBusy || trackerRunning}
                          onClick={() => setPendingSessionDelete(session)}
                        >
                          <Trash2 size={13} />
                        </Button>
                      </span>
                    </div>
                  ))}
                  {sessionPageCount > 1 && (
                    <nav className="time-session-pagination" aria-label="Paginação do histórico">
                      <span>
                        {Math.min(
                          (currentSessionPage - 1) * TIME_SESSION_PAGE_SIZE + 1,
                          sessions.length
                        )}
                        –{Math.min(currentSessionPage * TIME_SESSION_PAGE_SIZE, sessions.length)} de{' '}
                        {sessions.length}
                      </span>
                      <div>
                        <Button
                          variant="ghost"
                          type="button"
                          aria-label="Página anterior do histórico"
                          disabled={currentSessionPage <= 1}
                          onClick={() => setSessionPage((page) => Math.max(1, page - 1))}
                        >
                          <ChevronLeft size={14} />
                        </Button>
                        <span>
                          Página {currentSessionPage} de {sessionPageCount}
                        </span>
                        <Button
                          variant="ghost"
                          type="button"
                          aria-label="Próxima página do histórico"
                          disabled={currentSessionPage >= sessionPageCount}
                          onClick={() =>
                            setSessionPage((page) => Math.min(sessionPageCount, page + 1))
                          }
                        >
                          <ChevronRight size={14} />
                        </Button>
                      </div>
                    </nav>
                  )}
                </>
              )}
            </div>
          </ContentSection>
          {error && (
            <p className="task-error dialog-error" role="alert">
              {error}
            </p>
          )}
          <footer className="task-dialog-footer">
              <Button variant="secondary" className="dialog-cancel" type="button" onClick={() => setIsEditing(false)}>
              Cancelar edição
            </Button>
            <Button
              variant="primary"
              className="dialog-save"
              type="submit"
              data-sound="confirm"
              disabled={isSaving}
            >
              {isSaving ? 'Salvando...' : 'Salvar alterações'}
            </Button>
          </footer>
        </form>
        )}
        {!isEditing && (
          <div className="task-detail-view">
            <ContentSection title="Informações gerais" className="task-detail-section task-detail-overview">
              <div className="task-detail-hero-top">
                <span className="task-detail-status" style={{ '--status-color': taskStatus?.color ?? '#8d909b' } as React.CSSProperties}>{task.status}</span>
                {task.priority && <span className={`task-priority priority-${task.priority.toLowerCase()}`}><Flag size={12} fill="currentColor" />{priorityLabel(task.priority)}</span>}
              </div>
              <h3 className="task-detail-title">{task.title}</h3>
              {task.description.trim() ? <div className="task-detail-description"><MarkdownPreview value={normalizeTaskDescription(task.description)} /></div> : <p className="task-detail-empty">Sem descrição.</p>}
              {task.tags.length > 0 && <div className="task-table-tags" aria-label="Tags">{task.tags.map((tag) => <span className="task-tag-chip" key={tag.id} style={{ '--tag-color': tag.color } as React.CSSProperties}>{tag.name}</span>)}</div>}
            </ContentSection>
            <ContentSection title="Planejamento" className="task-detail-section">
              <dl className="task-detail-grid">
                <div><dt>Status</dt><dd>{task.status}</dd></div>
                <div><dt>Prioridade</dt><dd>{task.priority ? priorityLabel(task.priority) : 'Sem prioridade'}</dd></div>
                <div><dt>Início</dt><dd>{task.startAt ? formatDateTime(task.startAt, humanDateOptions) : 'Não definido'}</dd></div>
                <div>
                  <dt>Prazo</dt>
                  <dd>
                    {task.dueAt ? (
                      <span
                        className={`task-detail-deadline task-deadline${isOverdue ? ' overdue' : ''}${dueToday ? ' due-today' : ''}`}
                        aria-label={`${isOverdue ? 'Prazo vencido' : 'Prazo'}: ${formatDateTime(task.dueAt, humanDateOptions)}`}
                      >
                        {isOverdue && <AlertTriangle size={12} aria-hidden="true" />}
                        {dueToday && <Flag size={12} aria-hidden="true" />}
                        {isOverdue ? 'Vencida' : 'Prazo'}:{' '}
                        <time dateTime={task.dueAt}>{formatDateTime(task.dueAt, humanDateOptions)}</time>
                      </span>
                    ) : 'Não definido'}
                  </dd>
                </div>
                <div><dt>Estimativa</dt><dd>{task.estimatedSeconds === null ? 'Não definida' : formatEstimate(task.estimatedSeconds)}</dd></div>
                <div><dt>Tempo registrado</dt><dd>{formatEstimate(trackedSeconds + (trackerActive && trackerStartedAt ? Math.max(0, Math.floor((currentTime - new Date(trackerStartedAt).getTime()) / 1000)) : 0))}</dd></div>
                <div><dt>Criada em</dt><dd>{formatDateTime(task.createdAt, humanDateOptions)}</dd></div>
                <div><dt>Atualizada em</dt><dd>{formatDateTime(task.updatedAt, humanDateOptions)}</dd></div>
                {task.completedAt && <div><dt>Concluída em</dt><dd>{formatDateTime(task.completedAt, humanDateOptions)}</dd></div>}
              </dl>
            </ContentSection>
            <ContentSection title="Subtarefas" className="task-detail-section">
              <div className="task-detail-section-heading"><span>{task.subtaskProgress.completed} de {task.subtaskProgress.total} concluídas</span></div>
              {task.subtasks.length ? <ul className="task-detail-subtasks">{task.subtasks.map((subtask) => {
                const completed = Boolean(subtask.completedAt) || Boolean(statuses.find((status) => status.name === subtask.status)?.isCompleted)
                return <li key={subtask.id} className={completed ? 'completed' : ''}>
                  <button
                    className="task-detail-subtask-check"
                    type="button"
                    role="checkbox"
                    aria-checked={completed}
                    aria-label={`${completed ? 'Reabrir' : 'Concluir'} ${subtask.title}`}
                    title={`${completed ? 'Reabrir' : 'Concluir'} subtarefa`}
                    aria-pressed={completed}
                    disabled={subtaskBusy}
                    onClick={() => void mutateSubtask(() => completed
                      ? apiData.tasks.reopen(subtask.id)
                      : apiData.tasks.complete(subtask.id))}
                  >
                    {completed ? <Check size={14} /> : null}
                  </button>
                  <span>{subtask.title}</span>
                  <small>{subtask.status}</small>
                </li>
              })}</ul> : <p className="task-detail-empty">Nenhuma subtarefa.</p>}
              {subtaskError && <p className="setting-feedback error" role="alert">{subtaskError}</p>}
              <p className="task-detail-note">{task.completeWhenSubtasksComplete ? 'Concluir todas as subtarefas também conclui esta tarefa.' : 'A tarefa não é concluída automaticamente com as subtarefas.'}</p>
            </ContentSection>
            <ContentSection title="Rastreamento de tempo" className="task-detail-section">
              <div className="task-detail-section-heading"><span>{trackerActive ? 'Em andamento' : 'Pausado'}</span></div>
              <TimeTrackerControl taskId={task.id} taskTitle={task.title} active={trackerActive} startedAt={trackerStartedAt} totalSeconds={trackedSeconds} currentTime={currentTime} onToggle={onTrackerToggle} disabled={trackerDisabled || (trackerUnavailable && !trackerActive)} />
              {sessions.length ? <ul className="task-detail-sessions">{sessions.map((session) => <li key={session.id}><span>{formatDateTime(session.startedAt, humanDateOptions)} — {formatDateTime(session.endedAt, humanDateOptions)}</span><strong>{formatEstimate(session.durationSeconds)}</strong></li>)}</ul> : <p className="task-detail-empty">Nenhuma sessão registrada.</p>}
            </ContentSection>
            {error && <p className="task-error dialog-error" role="alert">{error}</p>}
            <footer className="task-dialog-footer"><Button variant="secondary" type="button" onClick={onClose}>Fechar</Button></footer>
          </div>
        )}
      </section>
      {pendingSessionDelete && (
        <ConfirmationDialog
          title="Excluir sessão?"
          message="Excluir esta sessão de trabalho? Esta ação não pode ser desfeita."
          confirmLabel="Excluir sessão"
          onCancel={() => setPendingSessionDelete(null)}
          onConfirm={() => {
            const session = pendingSessionDelete
            setPendingSessionDelete(null)
            void removeSession(session)
          }}
        />
      )}
      {showTemplateSave && (
        <Modal
          title="Salvar como modelo"
          onClose={() => setShowTemplateSave(false)}
          busy={templateSaveBusy}
        >
          {templateSaved ? (
            <div className="task-template-save-form">
              <p className="setting-feedback success" role="status">
                Modelo “{templateName}” salvo.
              </p>
              <div className="task-template-footer">
                <Button variant="primary" type="button" onClick={() => setShowTemplateSave(false)}>
                  Fechar
                </Button>
              </div>
            </div>
          ) : (
            <form
              className="task-template-save-form"
              onSubmit={(event) => void saveAsTemplate(event)}
            >
              <label className="form-field">
                <span>Nome do modelo</span>
                <Input
                  autoFocus
                  required
                  maxLength={MAX_TEMPLATE_NAME_LENGTH}
                  value={templateName}
                  onChange={(event) => setTemplateName(event.target.value)}
                />
              </label>
              <p className="setting-description">
                O modelo vai guardar o título, a descrição, a prioridade, as tags, a estimativa e as
                subtarefas desta tarefa.
              </p>
              {templateSaveError && (
                <p className="task-error" role="alert">
                  {templateSaveError}
                </p>
              )}
              <div className="task-template-footer">
                <Button
                  variant="secondary"
                  type="button"
                  disabled={templateSaveBusy}
                  onClick={() => setShowTemplateSave(false)}
                >
                  Cancelar
                </Button>
                <Button variant="primary" type="submit" disabled={templateSaveBusy}>
                  {templateSaveBusy ? 'Salvando...' : 'Salvar modelo'}
                </Button>
              </div>
            </form>
          )}
        </Modal>
      )}
    </div>,
    document.body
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
  const triggerRef = useRef<HTMLElement>(null)
  const [open, setOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const priorities: (TaskPriority | null)[] = [null, 'Urgente', 'Alta', 'Normal', 'Baixa']
  const priorityLabel = usePriorityLabel()
  const selectedLabel = priorityLabel(priority)
  return (
    <details
      ref={pickerRef}
      className="priority-picker"
      onToggle={() => setOpen(pickerRef.current?.open ?? false)}
    >
      <summary
        ref={triggerRef}
        className={`priority-picker-trigger ${priority ? `priority-${priority.toLowerCase()}` : 'priority-none'}`}
      >
        <Flag size={14} fill={priority ? 'currentColor' : 'none'} />
        <span>{selectedLabel}</span>
        <ChevronDown size={13} />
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
          <div className="priority-menu" role="menu">
            {priorities.map((item) => (
              <button
                key={item ?? 'none'}
                className={`priority-menu-item ${item ? `priority-${item.toLowerCase()}` : 'priority-none'}${item === priority ? ' selected' : ''}`}
                type="button"
                role="menuitemradio"
                aria-checked={item === priority}
                onClick={() => {
                  onChange(item)
                  setOpen(false)
                  pickerRef.current?.removeAttribute('open')
                }}
              >
                <Flag size={14} fill={item ? 'currentColor' : 'none'} />
                <span>{priorityLabel(item)}</span>
                {item === priority && <Check size={14} />}
              </button>
            ))}
          </div>
        </AdaptivePopover>
      )}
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
  return (
    <div className="form-field date-time-field">
      <span>
        {label} <small>Opcional</small>
      </span>
      <DateTimePicker
        label={label}
        value={value}
        onChange={onChange}
        allowTextEntry
        quickDatesSide={field === 'start' ? 'right' : 'left'}
        quickDates={getTaskDateQuickOptions(field)}
      />
    </div>
  )
}
