import { COMMON_TEXT } from '../../config/texts'
import { TaskTimeSection } from './TaskTimeSection'
import { useTaskSessions } from './useTaskSessions'
import { MAX_TASK_TITLE_LENGTH, MAX_TEMPLATE_NAME_LENGTH } from '../../../../shared/config'
import { data as apiData } from '../../api/data'
import { usePreferences, usePriorityLabel } from '../settings/preferencesContext'
import { createPortal } from 'react-dom'
import { useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  Check,
  ChevronDown,
  BookmarkPlus,
  Flag,
  FolderInput,
  Network,
  Pencil,
  Plus,
  Trash2,
  X
} from 'lucide-react'
import { Modal } from '../../components/Modal'
import { TaskBoard } from '../board/TaskBoard'
import { useModalExitAnimation } from '../../components/useModalExitAnimation'
import { playUiSound } from '../../components/uiSounds'
import type {
  Task,
  TaskPriority,
  TaskStatusDefinition,
  Tag,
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
import type { WorkspaceSummary } from '../../../../shared/workspace'
import { WorkspaceIconGlyph } from '../workspaces/workspaceIcons'
import {
  formatEstimate,
  formatDateTime,
  getTaskDateQuickOptions,
  isDueToday,
  parseDuration,
  toIsoDateTime,
  toLocalDateTime
} from './taskUtils'
import { displayName, tr } from '../../../../shared/i18n'

export function TaskDetailsDialog({
  workspaceId,
  workspaces,
  task,
  statuses,
  tags,
  error,
  onOpenAppearance,
  onRefresh,
  onClose,
  onSave,
  onSaveAsTemplate,
  onMove,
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
  workspaceId: string
  workspaces: WorkspaceSummary[]
  task: Task
  statuses: TaskStatusDefinition[]
  tags: Tag[]
  error: string
  onOpenAppearance: () => void
  onRefresh: () => Promise<void>
  onClose: () => void
  onSave: (input: UpdateTaskInput) => Promise<boolean>
  onSaveAsTemplate: (input: SaveTaskTemplateInput) => Promise<void>
  onMove: (workspaceId: string) => Promise<void>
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
  const backdropRef = useRef<HTMLDivElement>(null)
  useModalExitAnimation(backdropRef)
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
  const [showBoard, setShowBoard] = useState(false)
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
  const moveDestinations = workspaces.filter((workspace) => workspace.id !== workspaceId)
  const canMove = !task.parentTaskId && moveDestinations.length > 0
  const timeSectionProps = {
    task,
    trackerActive,
    trackerStartedAt,
    trackedSeconds,
    currentTime,
    onTrackerToggle,
    trackerDisabled,
    trackerUnavailable,
    trackerRunning,
    onTimeMutation
  }
  const timeSessions = useTaskSessions(timeSectionProps)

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
      setEstimateError(
        parseError instanceof Error
          ? parseError.message
          : tr('taskDetailsDialog.estimativaInvalida')
      )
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
        cause instanceof Error ? cause.message : tr('taskDetailsDialog.naoFoiPossivelSalvarO')
      )
    } finally {
      setTemplateSaveBusy(false)
    }
  }

  async function addSubtask(): Promise<void> {
    if (!newSubtaskTitle.trim()) return
    setSubtaskBusy(true)
    try {
      await apiData.tasks.create({ title: newSubtaskTitle, parentTaskId: task.id }, workspaceId)
      playUiSound('newTask')
      setNewSubtaskTitle('')
      setSubtaskError('')
      await onRefresh()
    } catch (error) {
      setSubtaskError(
        error instanceof Error ? error.message : tr('taskDetailsDialog.naoFoiPossivelCriarA')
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
        error instanceof Error ? error.message : tr('taskDetailsDialog.naoFoiPossivelAtualizarA')
      )
    } finally {
      setSubtaskBusy(false)
    }
  }

  return createPortal(
    <div
      className="dialog-backdrop"
      ref={backdropRef}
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
            <p className="eyebrow">{tr('taskDetailsDialog.detalhesDaTarefa')}</p>
            <h2 id="task-dialog-title">
              {isEditing
                ? tr('taskDetailsDialog.editarTarefa')
                : tr('taskDetailsDialog.visualizarTarefa')}
            </h2>
          </div>
          <div className="task-dialog-header-actions">
            {!isEditing && (
              <Button
                variant="ghost"
                type="button"
                iconOnly
                aria-label={tr('boardButton.abrirMural')}
                title={tr('boardButton.abrirMural')}
                onClick={() => setShowBoard(true)}
              >
                <Network size={16} aria-hidden="true" />
              </Button>
            )}
            {!isEditing && (
              <Button
                variant="ghost"
                type="button"
                iconOnly
                aria-label={tr('taskDetailsDialog.editarTarefa')}
                title={tr('taskDetailsDialog.editarTarefa')}
                onClick={() => setIsEditing(true)}
              >
                <Pencil size={16} aria-hidden="true" />
              </Button>
            )}
            {!isEditing && canMove && (
              <MoveTaskMenu task={task} destinations={moveDestinations} onMove={onMove} />
            )}
            <Button
              variant="ghost"
              type="button"
              iconOnly
              aria-label={tr('taskDetailsDialog.salvarTarefaComoModelo')}
              title={tr('taskDetailsDialog.salvarComoModelo')}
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
              data-sound="back"
              className="task-icon-action"
              type="button"
              aria-label={tr('taskDetailsDialog.fecharDetalhes')}
              onClick={onClose}
            >
              <X size={17} />
            </button>
          </div>
        </header>
        {isEditing && (
          <form className="task-details-form" onSubmit={submit}>
            <ContentSection
              title={tr('taskDetailsDialog.informacoesGerais')}
              className="form-field full-field task-form-section task-description-section"
            >
              <label className="form-field">
                <span>{tr('taskDetailsDialog.titulo')}</span>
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
                  {tr('boardCard.descricao')} <small>{tr('boardCard.opcional')}</small>
                </span>
                <MarkdownDescription value={description} onChange={setDescription} />
              </div>
            </ContentSection>
            <ContentSection
              collapsible
              defaultCollapsed
              title={tr('taskDetailsDialog.dataETempo')}
              className="form-field full-field task-form-section"
            >
              <div className="task-date-fields">
                <DateTimeField
                  label={tr('taskDetailsDialog.dataEHoraDeInicio')}
                  field="start"
                  value={startAt}
                  onChange={changeStartAt}
                />
                <DateTimeField
                  label={tr('taskDetailsDialog.dataEHoraLimite')}
                  field="due"
                  value={dueAt}
                  onChange={changeDueAt}
                />
                <fieldset className="form-field estimate-field full-field">
                  <legend>
                    {tr('taskDetailsDialog.estimativaDeDuracao')}{' '}
                    <small>{tr('boardCard.opcional')}</small>
                  </legend>
                  <p>{tr('taskDetailsDialog.tempoPrevistoParaRealizarA')}</p>
                  <Input
                    aria-label={tr('taskDetailsDialog.estimativaDeDuracao')}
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
              title={tr('taskDetailsDialog.marcadores')}
              className="form-field full-field task-form-section"
            >
              <div className="task-marker-fields">
                <label className="form-field priority-field">
                  <span>
                    {tr('taskDetailsDialog.prioridade')} <small>{tr('boardCard.opcional')}</small>
                  </span>
                  <PriorityPicker priority={priority} onChange={setPriority} />
                </label>
                <div className="form-field tag-select-field">
                  <span>
                    Tags <small>{tr('boardCard.opcional')}</small>
                  </span>
                  {tags.length ? (
                    <TagMultiSelect
                      tags={tags}
                      value={selectedTagIds}
                      onChange={setSelectedTagIds}
                    />
                  ) : (
                    <a
                      className="subtle-link tag-empty-action"
                      href="#preferencias"
                      onClick={(event) => {
                        event.preventDefault()
                        onOpenAppearance()
                      }}
                    >
                      {tr('taskDetailsDialog.cadastreUmaTagAqui')}
                    </a>
                  )}
                </div>
              </div>
            </ContentSection>
            <ContentSection
              title={tr('kanbanBoard.subtarefas')}
              className="form-field full-field task-form-section subtasks-section"
              collapsible
              defaultCollapsed
            >
              <p className="subtasks-progress-label">
                {tr('taskDetailsDialog.deConcluidas', {
                  completed: task.subtaskProgress.completed,
                  total: task.subtaskProgress.total
                })}
                {task.subtaskProgress.total > 0 && (
                  <strong>
                    {Math.round(
                      (task.subtaskProgress.completed / task.subtaskProgress.total) * 100
                    )}
                    %
                  </strong>
                )}
              </p>
              <div
                className="subtask-progress mb-2"
                role="progressbar"
                aria-label={tr('taskDetailsDialog.progressoDasSubtarefas')}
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
                      aria-label={`${completed ? tr('taskDetailsDialog.reabrir') : tr('ui.concluir')} ${subtask.title}`}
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
                      aria-label={tr('taskDetailsDialog.nomeDaSubtarefa')}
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
                      aria-label={tr('taskDetailsDialog.excluir', { title: subtask.title })}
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
                  aria-label={tr('taskDetailsDialog.tituloDaNovaSubtarefa')}
                  placeholder={tr('taskDetailsDialog.adicionarSubtarefa')}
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
                  {tr('statusSettings.adicionar')}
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
                  {tr('taskDetailsDialog.concluirTarefaAoFinalizarSubtarefas')}
                </Checkbox>
              </div>
            </ContentSection>
            <TaskTimeSection {...timeSectionProps} state={timeSessions} editing={true} />
            {error && (
              <p className="task-error dialog-error" role="alert">
                {error}
              </p>
            )}
            <footer className="task-dialog-footer">
              <Button
                data-sound="back"
                variant="secondary"
                className="dialog-cancel"
                type="button"
                onClick={() => setIsEditing(false)}
              >
                {tr('taskDetailsDialog.cancelarEdicao')}
              </Button>
              <Button
                variant="primary"
                className="dialog-save"
                type="submit"
                data-sound="confirm"
                disabled={isSaving}
              >
                {isSaving ? COMMON_TEXT.saving : COMMON_TEXT.saveChanges}
              </Button>
            </footer>
          </form>
        )}
        {!isEditing && (
          <div className="task-detail-view">
            <ContentSection
              title={tr('taskDetailsDialog.informacoesGerais')}
              className="task-detail-section task-detail-overview"
            >
              <div className="task-detail-hero-top">
                <span
                  className="task-detail-status"
                  style={
                    {
                      '--status-color': taskStatus?.color ?? 'var(--status-neutral)'
                    } as React.CSSProperties
                  }
                >
                  {task.status}
                </span>
                {task.priority && (
                  <span className={`task-priority priority-${task.priority.toLowerCase()}`}>
                    <Flag size={12} fill="currentColor" />
                    {priorityLabel(task.priority)}
                  </span>
                )}
              </div>
              <h3 className="task-detail-title">{task.title}</h3>
              {task.description.trim() ? (
                <div className="task-detail-description">
                  <MarkdownPreview value={normalizeTaskDescription(task.description)} />
                </div>
              ) : (
                <p className="task-detail-empty">{tr('taskDetailsDialog.semDescricao')}</p>
              )}
              {task.tags.length > 0 && (
                <div className="task-table-tags" aria-label="Tags">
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
              )}
            </ContentSection>
            <ContentSection
              title={tr('taskDetailsDialog.planejamento')}
              className="task-detail-section"
            >
              <dl className="task-detail-grid">
                <div>
                  <dt>Status</dt>
                  <dd>{task.status}</dd>
                </div>
                <div>
                  <dt>{tr('taskDetailsDialog.prioridade')}</dt>
                  <dd>
                    {task.priority
                      ? priorityLabel(task.priority)
                      : tr('preferencesContext.semPrioridade')}
                  </dd>
                </div>
                <div>
                  <dt>{tr('ganttBoard.inicio2')}</dt>
                  <dd>
                    {task.startAt
                      ? formatDateTime(task.startAt, humanDateOptions)
                      : tr('taskDetailsDialog.naoDefinido')}
                  </dd>
                </div>
                <div>
                  <dt>{tr('boardTypes.prazo')}</dt>
                  <dd>
                    {task.dueAt ? (
                      <span
                        className={`task-detail-deadline task-deadline${isOverdue ? ' overdue' : ''}${dueToday ? ' due-today' : ''}`}
                        aria-label={`${isOverdue ? tr('kanbanBoard.prazoVencido') : tr('boardTypes.prazo')}: ${formatDateTime(task.dueAt, humanDateOptions)}`}
                      >
                        {isOverdue && <AlertTriangle size={12} aria-hidden="true" />}
                        {dueToday && <Flag size={12} aria-hidden="true" />}
                        {isOverdue ? tr('taskDetailsDialog.vencida') : tr('boardTypes.prazo')}:{' '}
                        <time dateTime={task.dueAt}>
                          {formatDateTime(task.dueAt, humanDateOptions)}
                        </time>
                      </span>
                    ) : (
                      tr('taskDetailsDialog.naoDefinido')
                    )}
                  </dd>
                </div>
                <div>
                  <dt>{tr('taskDetailsDialog.estimativa')}</dt>
                  <dd>
                    {task.estimatedSeconds === null
                      ? tr('taskDetailsDialog.naoDefinida')
                      : formatEstimate(task.estimatedSeconds)}
                  </dd>
                </div>
                <div>
                  <dt>{tr('taskDetailsDialog.tempoRegistrado')}</dt>
                  <dd>
                    {formatEstimate(
                      trackedSeconds +
                        (trackerActive && trackerStartedAt
                          ? Math.max(
                              0,
                              Math.floor(
                                (currentTime - new Date(trackerStartedAt).getTime()) / 1000
                              )
                            )
                          : 0)
                    )}
                  </dd>
                </div>
                <div>
                  <dt>{tr('taskDetailsDialog.criadaEm')}</dt>
                  <dd>{formatDateTime(task.createdAt, humanDateOptions)}</dd>
                </div>
                <div>
                  <dt>{tr('taskDetailsDialog.atualizadaEm')}</dt>
                  <dd>{formatDateTime(task.updatedAt, humanDateOptions)}</dd>
                </div>
                {task.completedAt && (
                  <div>
                    <dt>{tr('taskDetailsDialog.concluidaEm')}</dt>
                    <dd>{formatDateTime(task.completedAt, humanDateOptions)}</dd>
                  </div>
                )}
              </dl>
            </ContentSection>
            <ContentSection title={tr('kanbanBoard.subtarefas')} className="task-detail-section">
              <div className="task-detail-section-heading">
                <span>
                  {tr('taskDetailsDialog.deConcluidas', {
                    completed: task.subtaskProgress.completed,
                    total: task.subtaskProgress.total
                  })}
                </span>
              </div>
              {task.subtasks.length ? (
                <ul className="task-detail-subtasks">
                  {task.subtasks.map((subtask) => {
                    const completed =
                      Boolean(subtask.completedAt) ||
                      Boolean(
                        statuses.find((status) => status.name === subtask.status)?.isCompleted
                      )
                    return (
                      <li key={subtask.id} className={completed ? 'completed' : ''}>
                        <button
                          className="task-detail-subtask-check"
                          type="button"
                          role="checkbox"
                          aria-checked={completed}
                          aria-label={`${completed ? tr('taskDetailsDialog.reabrir') : tr('ui.concluir')} ${subtask.title}`}
                          title={tr('taskDetailsDialog.subtarefa', {
                            v: completed ? tr('taskDetailsDialog.reabrir') : tr('ui.concluir')
                          })}
                          aria-pressed={completed}
                          disabled={subtaskBusy}
                          onClick={() =>
                            void mutateSubtask(() =>
                              completed
                                ? apiData.tasks.reopen(subtask.id)
                                : apiData.tasks.complete(subtask.id)
                            )
                          }
                        >
                          {completed ? <Check size={14} /> : null}
                        </button>
                        <span>{subtask.title}</span>
                        <small>{subtask.status}</small>
                      </li>
                    )
                  })}
                </ul>
              ) : (
                <p className="task-detail-empty">{tr('taskDetailsDialog.nenhumaSubtarefa')}</p>
              )}
              {subtaskError && (
                <p className="setting-feedback error" role="alert">
                  {subtaskError}
                </p>
              )}
              <p className="task-detail-note">
                {task.completeWhenSubtasksComplete
                  ? tr('taskDetailsDialog.concluirTodasAsSubtarefasTambem')
                  : tr('taskDetailsDialog.aTarefaNaoEConcluida')}
              </p>
            </ContentSection>
            <TaskTimeSection {...timeSectionProps} state={timeSessions} editing={false} />
            {error && (
              <p className="task-error dialog-error" role="alert">
                {error}
              </p>
            )}
            <footer className="task-dialog-footer">
              <Button data-sound="back" variant="secondary" type="button" onClick={onClose}>
                {tr('modal.fechar')}
              </Button>
            </footer>
          </div>
        )}
      </section>

      {showBoard && <TaskBoard task={task} onClose={() => setShowBoard(false)} />}

      {showTemplateSave && (
        <Modal
          title={tr('taskDetailsDialog.salvarComoModelo')}
          onClose={() => setShowTemplateSave(false)}
          busy={templateSaveBusy}
        >
          {templateSaved ? (
            <div className="task-template-save-form">
              <p className="setting-feedback success" role="status">
                {tr('taskDetailsDialog.modeloSalvo', { templateName })}
              </p>
              <div className="task-template-footer">
                <Button
                  data-sound="back"
                  variant="primary"
                  type="button"
                  onClick={() => setShowTemplateSave(false)}
                >
                  {tr('modal.fechar')}
                </Button>
              </div>
            </div>
          ) : (
            <form
              className="task-template-save-form"
              onSubmit={(event) => void saveAsTemplate(event)}
            >
              <label className="form-field">
                <span>{tr('taskDetailsDialog.nomeDoModelo')}</span>
                <Input
                  autoFocus
                  required
                  maxLength={MAX_TEMPLATE_NAME_LENGTH}
                  value={templateName}
                  onChange={(event) => setTemplateName(event.target.value)}
                />
              </label>
              <p className="setting-description">{tr('taskDetailsDialog.oModeloVaiGuardarO')}</p>
              {templateSaveError && (
                <p className="task-error" role="alert">
                  {templateSaveError}
                </p>
              )}
              <div className="task-template-footer">
                <Button
                  data-sound="back"
                  variant="secondary"
                  type="button"
                  disabled={templateSaveBusy}
                  onClick={() => setShowTemplateSave(false)}
                >
                  {COMMON_TEXT.cancel}
                </Button>
                <Button variant="primary" type="submit" disabled={templateSaveBusy}>
                  {templateSaveBusy ? COMMON_TEXT.saving : tr('taskDetailsDialog.salvarModelo')}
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

function MoveTaskMenu({
  task,
  destinations,
  onMove
}: {
  task: Task
  destinations: WorkspaceSummary[]
  onMove: (workspaceId: string) => Promise<void>
}): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const anchorRef = useRef<HTMLSpanElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const first = menuRef.current?.querySelector<HTMLButtonElement>(
      '[role="menuitem"]:not(:disabled)'
    )
    first?.focus()
  }, [open])

  function close(restoreFocus = false): void {
    if (busy) return
    setOpen(false)
    setError('')
    if (restoreFocus) anchorRef.current?.querySelector('button')?.focus()
  }

  function menuItems(): HTMLButtonElement[] {
    return Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ?? []
    )
  }

  async function choose(destinationId: string): Promise<void> {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await onMove(destinationId)
      setOpen(false)
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : tr('taskDetailsDialog.naoFoiPossivelMoverA')
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <span ref={anchorRef} className="task-move-anchor">
        <Button
          variant="ghost"
          type="button"
          iconOnly
          aria-label={tr('taskDetailsDialog.moverParaOutroWorkspace')}
          title={tr('taskDetailsDialog.moverParaOutroWorkspace')}
          aria-haspopup="menu"
          aria-expanded={open}
          disabled={busy}
          onClick={() => {
            if (busy) return
            setError('')
            setOpen((current) => !current)
          }}
        >
          <FolderInput size={16} aria-hidden="true" />
        </Button>
      </span>
      {open && (
        <AdaptivePopover anchorRef={anchorRef} onDismiss={() => close(false)}>
          <div
            ref={menuRef}
            className="task-move-menu"
            role="menu"
            aria-label={tr('taskDetailsDialog.moverParaWorkspace')}
            tabIndex={-1}
            onBlur={(event) => {
              const next = event.relatedTarget
              if (
                next instanceof Node &&
                (menuRef.current?.contains(next) || anchorRef.current?.contains(next))
              )
                return
              if (!busy) close(false)
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault()
                event.stopPropagation()
                close(true)
                return
              }
              if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
              const items = menuItems()
              if (!items.length) return
              event.preventDefault()
              const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement)
              let nextIndex = 0
              if (event.key === 'End') nextIndex = items.length - 1
              else if (event.key === 'ArrowDown')
                nextIndex = currentIndex < 0 ? 0 : (currentIndex + 1) % items.length
              else if (event.key === 'ArrowUp')
                nextIndex =
                  currentIndex < 0
                    ? items.length - 1
                    : (currentIndex - 1 + items.length) % items.length
              items[nextIndex].focus()
            }}
          >
            <p className="task-move-menu-title">{tr('taskDetailsDialog.moverParaWorkspace')}</p>
            {task.subtaskProgress.total > 0 && (
              <p className="task-move-menu-note">
                {tr('taskDetailsDialog.asSubtarefasSeraoMovidasJunto')}
              </p>
            )}
            {destinations.map((workspace) => (
              <button
                key={workspace.id}
                type="button"
                role="menuitem"
                className="workspace-tab-menu-item"
                disabled={busy}
                onClick={() => void choose(workspace.id)}
              >
                <WorkspaceIconGlyph icon={workspace.icon} size={14} />
                <span>{displayName(workspace.name)}</span>
              </button>
            ))}
            {busy && (
              <p className="task-move-menu-note" role="status">
                {tr('taskDetailsDialog.movendo')}
              </p>
            )}
            {error && (
              <p className="task-move-menu-error" role="alert">
                {error}
              </p>
            )}
          </div>
        </AdaptivePopover>
      )}
    </>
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
        {label} <small>{tr('boardCard.opcional')}</small>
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
