import { COMMON_TEXT } from '../../config/texts'
import { emptyContent, copyTemplate } from './templateContent'
import { TaskBoard } from '../board/TaskBoard'
import {
  MAX_TASK_TITLE_LENGTH,
  MAX_TEMPLATE_NAME_LENGTH,
  DEFAULT_SCHEDULE_TIME
} from '../../../../shared/config'
import { data as apiData } from '../../api/data'
import { PRIORITIES } from '../../../../shared/preferences'
import { usePriorityLabel } from '../settings/preferencesContext'
import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  CalendarDays,
  Clock,
  Copy,
  Flag,
  ListChecks,
  Network,
  Pencil,
  Plus,
  Trash2
} from 'lucide-react'
import type {
  Tag,
  Task,
  TaskPriority,
  TaskTemplate,
  TaskTemplateContent,
  TaskTemplateSubtask
} from '../../../../shared/task'
import {
  Button,
  Checkbox,
  ContentSection,
  Input,
  SelectPicker,
  TagMultiSelect
} from '../../components/ui'
import { Modal } from '../../components/Modal'
import { playUiSound } from '../../components/uiSounds'
import { MarkdownDescription } from './MarkdownDescription'
import { markdownToPlainText } from './markdown'
import { TemplateDateFields } from './TemplateDateFields'
import { formatEstimate, parseDuration } from './taskUtils'

// main.css: task-template-enter 380ms + 40ms cleanup margin; exit transition 220ms.
const TEMPLATE_ENTER_CLEANUP_MS = 420
const TEMPLATE_REMOVE_WAIT_MS = 220

type Mode = 'list' | 'edit' | 'review'

const emptySubtask = (): TaskTemplateSubtask => ({ title: '' })

function describeDateSchedule(
  mode: 'fixed' | 'after' | null,
  dayOffset: number | null,
  fixedTime: string | null,
  elapsedMinutes: number | null
): string {
  if (mode === null || dayOffset === null) return 'Sem data'
  const dayLabel =
    dayOffset === 0 ? 'mesmo dia' : `após ${dayOffset} ${dayOffset === 1 ? 'dia' : 'dias'}`
  if (mode === 'fixed') return `${dayLabel}, ${fixedTime ?? DEFAULT_SCHEDULE_TIME}`
  const hours = Math.floor((elapsedMinutes ?? 0) / 60)
  const minutes = (elapsedMinutes ?? 0) % 60
  const timeLabel = [hours ? `${hours}h` : '', minutes ? `${minutes}min` : '']
    .filter(Boolean)
    .join(' ')
  if (timeLabel) return `${dayLabel}, +${timeLabel} do uso`
  return dayOffset === 0 ? 'no momento do uso' : dayLabel
}

export function TaskTemplatesDialog({
  workspaceId,
  tags,
  onClose,
  onCreated
}: {
  workspaceId: string
  tags: Tag[]
  onClose: () => void
  onCreated: (task: Task) => void
}): React.JSX.Element {
  const priorityLabel = usePriorityLabel()
  const priorities = [
    { value: '', label: priorityLabel(null) },
    ...PRIORITIES.map((value) => ({ value, label: priorityLabel(value) }))
  ]
  const [templates, setTemplates] = useState<TaskTemplate[]>([])
  const [mode, setMode] = useState<Mode>('list')
  const [target, setTarget] = useState<TaskTemplate | null>(null)
  const [name, setName] = useState('')
  const [content, setContent] = useState<TaskTemplateContent | null>(null)
  const [estimate, setEstimate] = useState('')
  const [deleting, setDeleting] = useState('')
  const [enteringTemplateIds, setEnteringTemplateIds] = useState<Set<string>>(() => new Set())
  const [exitingTemplateIds, setExitingTemplateIds] = useState<Set<string>>(() => new Set())
  const templateIdsBeforeSave = useRef<Set<string>>(new Set())
  const [search, setSearch] = useState('')
  const [selectedTemplateIds, setSelectedTemplateIds] = useState<string[]>([])
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [boardOpen, setBoardOpen] = useState(false)

  async function refresh(): Promise<void> {
    const items = await apiData.templates.list()
    const enteringIds = new Set(
      items.filter((item) => !templateIdsBeforeSave.current.has(item.id)).map((item) => item.id)
    )
    templateIdsBeforeSave.current = new Set(items.map((item) => item.id))
    setTemplates(items)
    if (enteringIds.size) {
      setEnteringTemplateIds(enteringIds)
      window.setTimeout(() => setEnteringTemplateIds(new Set()), TEMPLATE_ENTER_CLEANUP_MS)
    }
  }

  useEffect(() => {
    let cancelled = false
    apiData.templates
      .list()
      .then((items) => {
        if (!cancelled) {
          templateIdsBeforeSave.current = new Set(items.map((item) => item.id))
          setTemplates(items)
        }
      })
      .catch((cause: unknown) => {
        if (!cancelled)
          setError(cause instanceof Error ? cause.message : 'Não foi possível carregar os modelos.')
      })
    return () => {
      cancelled = true
    }
  }, [])

  function begin(template: TaskTemplate, nextMode: Exclude<Mode, 'list'>): void {
    setTarget(nextMode === 'edit' ? template : null)
    setName(template.name)
    const nextContent = copyTemplate(template)
    setContent(nextContent)
    setEstimate(formatEstimate(template.estimatedSeconds))
    setError('')
    setMode(nextMode)
  }

  function beginNew(): void {
    setTarget(null)
    setName('')
    setContent(emptyContent())
    setEstimate('')
    setError('')
    setMode('edit')
  }

  function updateContent(change: Partial<TaskTemplateContent>): void {
    setContent((current) => (current ? { ...current, ...change } : current))
  }

  function updateSubtask(index: number, change: Partial<TaskTemplateSubtask>): void {
    setContent((current) =>
      current
        ? {
            ...current,
            subtasks: current.subtasks.map((item, itemIndex) =>
              itemIndex === index ? { ...item, ...change } : item
            )
          }
        : current
    )
  }

  function readContent(): TaskTemplateContent {
    if (!content) throw new Error('O conteúdo do modelo não foi carregado.')
    return {
      ...content,
      estimatedSeconds: parseDuration(estimate)
    }
  }

  async function save(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const nextContent = readContent()
      if (mode === 'review') {
        onCreated(await apiData.templates.createTask(nextContent, workspaceId))
      } else {
        await apiData.templates.save({ name, content: nextContent }, target?.id)
        await refresh()
        setMode('list')
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível salvar as alterações.')
    } finally {
      setBusy(false)
    }
  }

  async function duplicate(template: TaskTemplate): Promise<void> {
    setBusy(true)
    setError('')
    try {
      await apiData.templates.duplicate(template.id)
      await refresh()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível duplicar o modelo.')
    } finally {
      setBusy(false)
    }
  }

  async function remove(template: TaskTemplate): Promise<void> {
    if (deleting !== template.id) {
      setDeleting(template.id)
      playUiSound('attention')
      return
    }
    setBusy(true)
    setError('')
    setExitingTemplateIds(new Set([template.id]))
    try {
      await new Promise((resolve) => window.setTimeout(resolve, TEMPLATE_REMOVE_WAIT_MS))
      await apiData.templates.delete(template.id)
      setDeleting('')
      setSelectedTemplateIds((current) => current.filter((id) => id !== template.id))
      await refresh()
    } catch (cause) {
      setExitingTemplateIds(new Set())
      setError(cause instanceof Error ? cause.message : 'Não foi possível excluir o modelo.')
    } finally {
      setBusy(false)
    }
  }

  function toggleTemplateSelection(id: string, checked: boolean): void {
    setSelectedTemplateIds((current) =>
      checked ? [...new Set([...current, id])] : current.filter((item) => item !== id)
    )
    setConfirmBulkDelete(false)
  }

  async function removeSelected(): Promise<void> {
    if (!confirmBulkDelete) {
      setConfirmBulkDelete(true)
      playUiSound('attention')
      return
    }
    setBusy(true)
    setError('')
    setExitingTemplateIds(new Set(selectedTemplateIds))
    try {
      await new Promise((resolve) => window.setTimeout(resolve, TEMPLATE_REMOVE_WAIT_MS))
      for (const id of selectedTemplateIds) await apiData.templates.delete(id)
      setSelectedTemplateIds([])
      setConfirmBulkDelete(false)
      setDeleting('')
      await refresh()
    } catch (cause) {
      setExitingTemplateIds(new Set())
      setError(cause instanceof Error ? cause.message : 'Não foi possível excluir os modelos.')
      await refresh()
    } finally {
      setBusy(false)
    }
  }

  const filteredTemplates = templates.filter((template) =>
    template.name.toLocaleLowerCase('pt-BR').includes(search.trim().toLocaleLowerCase('pt-BR'))
  )
  const allFilteredSelected =
    filteredTemplates.length > 0 &&
    filteredTemplates.every((item) => selectedTemplateIds.includes(item.id))

  const title =
    mode === 'list'
      ? 'Modelos de tarefa'
      : mode === 'review'
        ? 'Criar tarefa a partir do modelo'
        : target
          ? 'Editar modelo'
          : 'Novo modelo'

  const boardBlocks = content?.board?.items.length ?? 0

  return (
    <>
      <Modal
        title={title}
        onClose={onClose}
        busy={busy}
        actions={
          mode !== 'list' && content ? (
            <Button
              type="button"
              variant="ghost"
              iconOnly
              className={boardBlocks ? 'has-board' : undefined}
              disabled={busy}
              aria-label={boardBlocks ? 'Editar mural' : 'Montar mural'}
              title={
                boardBlocks
                  ? `Mural: ${boardBlocks} ${boardBlocks === 1 ? 'bloco' : 'blocos'}`
                  : 'Montar mural'
              }
              onClick={() => setBoardOpen(true)}
            >
              <Network size={17} />
            </Button>
          ) : null
        }
      >
        <div className="task-template-dialog">
          {mode === 'list' ? (
            <>
              <div className="task-template-list-heading">
                <p className="setting-description">
                  Use um modelo existente ou crie um novo sem partir de uma tarefa.
                </p>
                <Button variant="primary" type="button" onClick={beginNew}>
                  <Plus size={14} /> Novo modelo
                </Button>
              </div>
              {templates.length > 0 && (
                <>
                  <Input
                    type="search"
                    aria-label="Buscar modelos pelo título"
                    placeholder="Buscar por título..."
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                  />
                  <div className="task-template-bulk-actions">
                    <Checkbox
                      checked={allFilteredSelected}
                      onChange={(checked) => {
                        const visibleIds = filteredTemplates.map((item) => item.id)
                        setSelectedTemplateIds((current) =>
                          checked
                            ? [...new Set([...current, ...visibleIds])]
                            : current.filter((id) => !visibleIds.includes(id))
                        )
                        setConfirmBulkDelete(false)
                      }}
                      disabled={busy || filteredTemplates.length === 0}
                    >
                      Selecionar todos ({filteredTemplates.length})
                    </Checkbox>
                    {selectedTemplateIds.length > 0 && (
                      <div className="task-template-bulk-delete">
                        <Button
                          variant={confirmBulkDelete ? 'destructive' : 'ghost'}
                          type="button"
                          data-sound={confirmBulkDelete ? 'delete' : undefined}
                          disabled={busy}
                          onClick={() => void removeSelected()}
                        >
                          <Trash2 size={14} />{' '}
                          {confirmBulkDelete
                            ? `Confirmar exclusão de ${selectedTemplateIds.length}`
                            : `Excluir selecionados (${selectedTemplateIds.length})`}
                        </Button>
                        {confirmBulkDelete && (
                          <Button
                            data-sound="back"
                            variant="ghost"
                            type="button"
                            disabled={busy}
                            onClick={() => setConfirmBulkDelete(false)}
                          >
                            {COMMON_TEXT.cancel}
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                </>
              )}
              {filteredTemplates.length ? (
                <div className="task-template-list">
                  {filteredTemplates.map((template) => (
                    <article
                      className={`task-template-card${selectedTemplateIds.includes(template.id) ? ' selected' : ''}${enteringTemplateIds.has(template.id) ? ' is-entering' : ''}${exitingTemplateIds.has(template.id) ? ' is-exiting' : ''}`}
                      key={template.id}
                    >
                      <h3 className="task-template-card-name">{template.name}</h3>
                      <div className="task-template-actions">
                        <Checkbox
                          checked={selectedTemplateIds.includes(template.id)}
                          onChange={(checked) => toggleTemplateSelection(template.id, checked)}
                          disabled={busy}
                        >
                          <span className="sr-only">Selecionar {template.name}</span>
                        </Checkbox>
                        <Button
                          variant="outline"
                          type="button"
                          iconOnly
                          aria-label={`Editar ${template.name}`}
                          title="Editar"
                          disabled={busy}
                          onClick={() => begin(template, 'edit')}
                        >
                          <Pencil size={14} aria-hidden="true" />
                        </Button>
                        <Button
                          variant="outline"
                          type="button"
                          iconOnly
                          aria-label={`Duplicar ${template.name}`}
                          title="Duplicar"
                          disabled={busy}
                          onClick={() => void duplicate(template)}
                        >
                          <Copy size={14} aria-hidden="true" />
                        </Button>
                        <Button
                          variant={deleting === template.id ? 'destructive' : 'outline'}
                          type="button"
                          iconOnly={deleting !== template.id}
                          data-sound={deleting === template.id ? 'delete' : undefined}
                          aria-label={
                            deleting === template.id
                              ? `Confirmar exclusão de ${template.name}`
                              : `Excluir ${template.name}`
                          }
                          title={deleting === template.id ? 'Confirmar exclusão' : 'Excluir'}
                          disabled={busy}
                          onClick={() => void remove(template)}
                        >
                          {deleting === template.id ? (
                            'Confirmar'
                          ) : (
                            <Trash2 size={14} aria-hidden="true" />
                          )}
                        </Button>
                        {deleting === template.id && (
                          <Button
                            data-sound="back"
                            variant="ghost"
                            type="button"
                            onClick={() => setDeleting('')}
                          >
                            {COMMON_TEXT.cancel}
                          </Button>
                        )}
                        <Button
                          variant="outline"
                          className="task-template-use"
                          type="button"
                          disabled={busy}
                          onClick={() => begin(template, 'review')}
                        >
                          Usar
                        </Button>
                      </div>
                      <div className="task-template-card-copy">
                        <p className="task-template-card-title">{template.title}</p>
                        {template.description.trim() && (
                          <p className="task-template-card-description">
                            {markdownToPlainText(template.description)}
                          </p>
                        )}
                        <div className="task-template-meta">
                          {tags
                            .filter((tag) => template.tagIds.includes(tag.id))
                            .map((tag) => (
                              <span
                                key={tag.id}
                                className="ui-tag-chip"
                                style={{ '--tag-color': tag.color } as React.CSSProperties}
                              >
                                {tag.name}
                              </span>
                            ))}
                          {template.estimatedSeconds !== null && (
                            <span className="task-template-meta-item">
                              <Clock size={12} aria-hidden="true" />
                              <span>
                                <span className="sr-only">Estimativa: </span>
                                {formatEstimate(template.estimatedSeconds)}
                              </span>
                            </span>
                          )}
                          {template.startScheduleMode !== null && (
                            <span className="task-template-meta-item">
                              <CalendarDays size={12} aria-hidden="true" />
                              <span>
                                Início:{' '}
                                {describeDateSchedule(
                                  template.startScheduleMode,
                                  template.startDayOffset,
                                  template.startFixedTime,
                                  template.startElapsedMinutes
                                )}
                              </span>
                            </span>
                          )}
                        </div>
                        <div className="task-template-meta">
                          {template.dueScheduleMode !== null && (
                            <span className="task-template-meta-item">
                              <Flag size={12} aria-hidden="true" />
                              <span>
                                Prazo:{' '}
                                {describeDateSchedule(
                                  template.dueScheduleMode,
                                  template.dueDayOffset,
                                  template.dueFixedTime,
                                  template.dueElapsedMinutes
                                )}
                              </span>
                            </span>
                          )}
                          {template.subtasks.length > 0 && (
                            <span className="task-template-meta-item">
                              <ListChecks size={12} aria-hidden="true" />
                              {template.subtasks.length}{' '}
                              {template.subtasks.length === 1 ? 'subtarefa' : 'subtarefas'}
                            </span>
                          )}
                          {template.priority && <span>Prioridade: {template.priority}</span>}
                          {template.board && (
                            <span className="task-template-meta-item">
                              <Network size={12} aria-hidden="true" />
                              Com mural
                            </span>
                          )}
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              ) : templates.length > 0 ? (
                <div className="task-template-empty">
                  <p>Nenhum modelo encontrado para “{search}”.</p>
                </div>
              ) : (
                <div className="task-template-empty">
                  <Plus size={20} />
                  <p>
                    Crie um modelo aqui ou salve uma tarefa existente como modelo pelos detalhes
                    dela.
                  </p>
                </div>
              )}
              <div className="task-template-footer">
                <Button data-sound="back" variant="secondary" type="button" onClick={onClose}>
                  Fechar
                </Button>
              </div>
            </>
          ) : content ? (
            <form className="task-template-form" onSubmit={(event) => void save(event)}>
              {mode === 'review' && (
                <p className="setting-description">
                  Revise os dados da tarefa. As alterações feitas aqui não modificam o modelo.
                </p>
              )}
              <ContentSection
                title="Informações gerais"
                className="form-field full-field task-form-section task-description-section"
              >
                {mode === 'edit' && (
                  <label className="form-field">
                    <span>Nome do modelo</span>
                    <Input
                      required
                      maxLength={MAX_TEMPLATE_NAME_LENGTH}
                      value={name}
                      onChange={(event) => setName(event.target.value)}
                    />
                  </label>
                )}
                <label className="form-field">
                  <span>Título da tarefa</span>
                  <Input
                    required
                    maxLength={MAX_TASK_TITLE_LENGTH}
                    value={content.title}
                    onChange={(event) => updateContent({ title: event.target.value })}
                  />
                </label>
                <div className="form-field">
                  <span>Descrição</span>
                  <MarkdownDescription
                    value={content.description}
                    onChange={(description) => updateContent({ description })}
                  />
                </div>
              </ContentSection>
              <ContentSection
                collapsible
                defaultCollapsed
                title="Data e tempo"
                className="form-field full-field task-form-section"
              >
                <TemplateDateFields
                  startScheduleMode={content.startScheduleMode}
                  startDayOffset={content.startDayOffset}
                  startFixedTime={content.startFixedTime}
                  startElapsedMinutes={content.startElapsedMinutes}
                  dueScheduleMode={content.dueScheduleMode}
                  dueDayOffset={content.dueDayOffset}
                  dueFixedTime={content.dueFixedTime}
                  dueElapsedMinutes={content.dueElapsedMinutes}
                  onStartChange={(value) => updateContent(value)}
                  onDueChange={(value) => updateContent(value)}
                />
                <label className="form-field">
                  <span>Estimativa</span>
                  <Input
                    inputMode="text"
                    placeholder="Ex.: 1h 20m"
                    value={estimate}
                    onChange={(event) => setEstimate(event.target.value)}
                  />
                </label>
              </ContentSection>
              <ContentSection
                collapsible
                defaultCollapsed
                title="Marcadores"
                className="form-field full-field task-form-section"
              >
                <div className="task-template-field-grid">
                  <label className="form-field">
                    <span>Prioridade</span>
                    <SelectPicker
                      label="Prioridade"
                      value={content.priority ?? ''}
                      options={priorities}
                      onChange={(value) =>
                        updateContent({ priority: (value || null) as TaskPriority | null })
                      }
                    />
                  </label>
                  <div className="form-field">
                    <span>Tags</span>
                    <TagMultiSelect
                      tags={tags}
                      value={content.tagIds}
                      onChange={(tagIds) => updateContent({ tagIds })}
                    />
                  </div>
                </div>
              </ContentSection>
              <ContentSection
                collapsible
                defaultCollapsed
                title="Subtarefas"
                className="form-field full-field task-form-section"
              >
                <div className="task-template-subtasks">
                  <div className="task-template-subtasks-heading">
                    <p className="setting-description">
                      {content.subtasks.length} subtarefas neste modelo.
                    </p>
                    <Button
                      variant="outline"
                      type="button"
                      onClick={() => {
                        updateContent({ subtasks: [...content.subtasks, emptySubtask()] })
                      }}
                    >
                      <Plus size={14} /> Adicionar
                    </Button>
                  </div>
                  {content.subtasks.map((item, index) => (
                    <div className="task-template-subtask-row" key={index}>
                      <Input
                        required
                        maxLength={MAX_TASK_TITLE_LENGTH}
                        aria-label={`Título da subtarefa ${index + 1}`}
                        placeholder={`Subtarefa ${index + 1}`}
                        value={item.title}
                        onChange={(event) => updateSubtask(index, { title: event.target.value })}
                      />
                      <Button
                        variant="ghost"
                        type="button"
                        aria-label={`Remover subtarefa ${index + 1}`}
                        onClick={() => {
                          updateContent({
                            subtasks: content.subtasks.filter((_, itemIndex) => itemIndex !== index)
                          })
                        }}
                      >
                        <Trash2 size={14} />
                      </Button>
                    </div>
                  ))}
                </div>
              </ContentSection>
              {error && (
                <p className="task-error" role="alert">
                  {error}
                </p>
              )}
              <div className="task-template-footer">
                <Button
                  data-sound="back"
                  variant="secondary"
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setMode('list')
                    setError('')
                  }}
                >
                  <ArrowLeft size={14} /> Voltar
                </Button>
                <Button variant="primary" type="submit" disabled={busy}>
                  {busy
                    ? COMMON_TEXT.saving
                    : mode === 'review'
                      ? 'Criar tarefa'
                      : target
                        ? 'Salvar modelo'
                        : 'Criar modelo'}
                </Button>
              </div>
            </form>
          ) : null}
          {error && mode === 'list' && (
            <p className="task-error" role="alert">
              {error}
            </p>
          )}
        </div>
      </Modal>
      {boardOpen && content && (
        // Fora do diálogo na árvore do React, para os cliques do mural não chegarem nele.
        <TaskBoard
          draft={{
            title: name || content.title || 'Novo modelo',
            content: content.board ?? null,
            onChange: (board) => updateContent({ board })
          }}
          onClose={() => setBoardOpen(false)}
        />
      )}
    </>
  )
}
