import { MAX_TASK_TITLE_LENGTH } from '../../../../shared/config'
import { data as apiData } from '../../api/data'
import { useEffect, useRef, useState, useMemo } from 'react'
import {
  ArrowDownWideNarrow,
  ArrowUpWideNarrow,
  ChartGantt,
  Check,
  ChevronDown,
  ChevronRight,
  CirclePlus,
  Columns3,
  ListTodo,
  PanelsTopLeft,
  Table2,
  Trash2,
  X
} from 'lucide-react'
import type {
  SaveTaskTemplateInput,
  Tag,
  Task,
  TaskStatusDefinition,
  TimeTrackerState
} from '../../../../shared/task'
import { Button, Input, SelectPicker } from '../../components/ui'
import { AppToast } from '../../components/AppToast'
import { playUiSound } from '../../components/uiSounds'
import { ConfirmationDialog } from '../../components/ConfirmationDialog'
import { TaskDetailsDialog } from './TaskDetailsDialog'
import { TASKS_CHANGED_EVENT, TRACKER_CHANGED_EVENT } from '../board/boardEvents'
import { TaskFilters } from './TaskFilters'
import { EMPTY_TASK_FILTERS, filterTasks, type TaskFiltersState } from './filterTasks'
import { TaskRow } from './TaskRow'
import { KanbanBoard } from './KanbanBoard'
import { GanttBoard } from './GanttBoard'
import {
  DEFAULT_TASK_ORGANIZATION,
  groupTasks,
  sortTasks,
  TASK_COLLAPSED_GROUPS_STORAGE_KEY,
  type TaskOrganization
} from './organizeTasks'
import { TaskTable } from './TaskTable'
import { usePreferences, usePriorityLabel } from '../settings/preferencesContext'
import { TaskTemplatesDialog } from './TaskTemplatesDialog'
import { useContentWorkspace, useWorkspaces } from '../workspaces/workspaceContext'
import {
  getCachedWorkspaceData,
  invalidateCachedWorkspace,
  setCachedStatuses,
  setCachedTags,
  setCachedTasks,
  setCachedTracker
} from '../workspaces/workspaceDataCache'
import { GENERAL_WORKSPACE_ID } from '../../../../shared/workspace'
import { TaskOriginContext } from './originContext'
import { getWorkspaceFilters, loadWorkspaceFilters, saveWorkspaceFilters } from './workspaceFilters'
import { tr } from '../../../../shared/i18n'

// main.css: task-created 280ms + 40ms cleanup margin; task-removed 180ms + 10ms.
const TASK_ENTER_CLEANUP_MS = 320
const TASK_REMOVE_WAIT_MS = 190

type PendingTaskDeletion =
  { kind: 'task'; task: Task } | { kind: 'group'; groupName: string; tasks: Task[] }

function findTask(tasks: Task[], id: string): Task | undefined {
  for (const task of tasks) {
    const found = task.id === id ? task : findTask(task.subtasks, id)
    if (found) return found
  }
  return undefined
}

export function TaskWorkspace({
  notificationTaskId,
  notificationWorkspaceId,
  onNotificationTaskOpened,
  onOpenAppearance,
  view,
  onViewChange,
  renderHeader
}: {
  notificationTaskId?: string | null
  notificationWorkspaceId?: string | null
  onNotificationTaskOpened?: () => void
  onOpenAppearance: () => void
  view: 'list' | 'table' | 'kanban' | 'gantt'
  onViewChange?: (view: 'list' | 'table' | 'kanban' | 'gantt') => void
  renderHeader?: (data: {
    tasks: Task[]
    statuses: TaskStatusDefinition[]
    currentTime: number
    isLoading: boolean
    overdueOnly: boolean
    onToggleOverdue: () => void
  }) => React.ReactNode
}): React.JSX.Element {
  const { preferences, save } = usePreferences()
  const { id: workspaceId } = useContentWorkspace()
  const { workspaces, prefetchWorkspace } = useWorkspaces()
  const priorityLabel = usePriorityLabel()
  const [initialCache] = useState(() => getCachedWorkspaceData(workspaceId))
  const [tasks, setTasks] = useState<Task[]>(() => initialCache?.tasks ?? [])
  const tasksRef = useRef(tasks)
  const mutationVersionRef = useRef(0)
  useEffect(() => {
    tasksRef.current = tasks
  }, [tasks])
  function commitTasks(next: Task[]): void {
    mutationVersionRef.current += 1
    tasksRef.current = next
    setCachedTasks(workspaceId, next)
    setTasks(next)
  }
  const isGeneral = workspaceId === GENERAL_WORKSPACE_ID
  // Uma alteração aqui deixa velha a cópia em cache das outras visões que têm a tarefa.
  function invalidateOtherViews(): void {
    if (!isGeneral) invalidateCachedWorkspace(GENERAL_WORKSPACE_ID)
    else
      for (const workspace of workspaces)
        if (workspace.id !== GENERAL_WORKSPACE_ID) invalidateCachedWorkspace(workspace.id)
  }
  function updateTasks(updater: (current: Task[]) => Task[]): void {
    commitTasks(updater(tasksRef.current))
    invalidateOtherViews()
  }
  const [enteringTaskIds, setEnteringTaskIds] = useState<Set<string>>(() => new Set())
  const [exitingTaskIds, setExitingTaskIds] = useState<Set<string>>(() => new Set())
  const [localView, setLocalView] = useState(view)
  const activeView = onViewChange ? view : localView
  const taskListRef = useRef<HTMLDivElement>(null)
  const previousViewRef = useRef(activeView)
  useEffect(() => {
    const changed = previousViewRef.current !== activeView
    previousViewRef.current = activeView
    const list = taskListRef.current
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    if (!changed || !list || preferences.reduceMotion || reducedMotion.matches) return

    const transition = list.animate(
      [
        { opacity: 0, transform: 'translateY(8px)' },
        { opacity: 1, transform: 'translateY(0)' }
      ],
      { duration: 220, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' }
    )
    const cancelForReducedMotion = (): void => {
      if (reducedMotion.matches) transition.cancel()
    }
    reducedMotion.addEventListener('change', cancelForReducedMotion)
    return () => {
      transition.cancel()
      reducedMotion.removeEventListener('change', cancelForReducedMotion)
    }
  }, [activeView, preferences.reduceMotion])
  const [isLoading, setIsLoading] = useState(!initialCache)
  const [newTitle, setNewTitle] = useState('')
  const [error, setError] = useState('')
  const [selectedTask, setSelectedTask] = useState<Task | null>(null)
  const [moveNotice, setMoveNotice] = useState<{ id: number; message: string } | null>(null)
  const moveNoticeIdRef = useRef(0)
  useEffect(() => {
    if (!notificationTaskId || isLoading) return
    if (notificationWorkspaceId && notificationWorkspaceId !== workspaceId) return
    let cancelled = false
    void apiData.tasks
      .listView(workspaceId)
      .then((loadedTasks) => {
        if (cancelled) return
        const task = findTask(loadedTasks, notificationTaskId)
        if (task) setSelectedTask(task)
        else setError(tr('taskWorkspace.aTarefaDestaNotificacaoNao'))
        onNotificationTaskOpened?.()
      })
      .catch((cause: unknown) => {
        if (!cancelled) {
          setError(
            cause instanceof Error ? cause.message : tr('taskWorkspace.naoFoiPossivelAbrirA')
          )
          onNotificationTaskOpened?.()
        }
      })
    return () => {
      cancelled = true
    }
  }, [
    notificationTaskId,
    notificationWorkspaceId,
    onNotificationTaskOpened,
    isLoading,
    workspaceId
  ])
  const [showTemplates, setShowTemplates] = useState(false)
  const [pendingDelete, setPendingDelete] = useState<PendingTaskDeletion | null>(null)
  const [currentTime, setCurrentTime] = useState(Date.now)
  const [statuses, setStatuses] = useState<TaskStatusDefinition[]>(
    () => initialCache?.statuses ?? []
  )
  const [tags, setTags] = useState<Tag[]>(() => initialCache?.tags ?? [])
  const [tracker, setTracker] = useState<TimeTrackerState>(
    () => initialCache?.tracker ?? { active: null, totals: {} }
  )
  const trackerMutationRef = useRef(0)
  // O bloco de tempo do mural inicia e pausa o cronômetro fora desta tela.
  useEffect(() => {
    const refresh = (): void => {
      void apiData.tracker.get().then((next) => {
        setTracker(next)
        setCachedTracker(next)
      })
    }
    window.addEventListener(TRACKER_CHANGED_EVENT, refresh)
    return () => window.removeEventListener(TRACKER_CHANGED_EVENT, refresh)
  }, [])

  function commitTracker(next: TimeTrackerState): void {
    trackerMutationRef.current += 1
    setCachedTracker(next)
    setTracker(next)
  }
  const [trackerBusy, setTrackerBusy] = useState(false)
  const [filters, setFiltersState] = useState<TaskFiltersState>(() =>
    getWorkspaceFilters(workspaceId)
  )
  const filtersTouchedRef = useRef(false)
  function setFilters(next: TaskFiltersState): void {
    filtersTouchedRef.current = true
    setFiltersState(next)
    saveWorkspaceFilters(workspaceId, next).catch(() =>
      setError(tr('taskWorkspace.naoFoiPossivelSalvarOs'))
    )
  }
  useEffect(() => {
    let alive = true
    loadWorkspaceFilters(workspaceId)
      .then((saved) => {
        if (alive && !filtersTouchedRef.current) setFiltersState(saved)
      })
      .catch(() => {
        if (alive) setError(tr('taskWorkspace.naoFoiPossivelCarregarOs'))
      })
    return () => {
      alive = false
    }
  }, [workspaceId])
  const [organization, setOrganization] = useState<TaskOrganization>(
    () => preferences.taskOrganization
  )
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(() => new Set())
  const filteredTasks = filterTasks(tasks, filters, tracker, statuses, currentTime)
  const organizedTasks = sortTasks(filteredTasks, organization, tracker, currentTime)
  // A preferência é global, mas agrupar por workspace só faz sentido no Geral.
  const groupBy = organization.groupBy === 'workspace' && !isGeneral ? 'none' : organization.groupBy
  const taskGroups = groupTasks(organizedTasks, groupBy, statuses, tags, priorityLabel, workspaces)
  const originNames = useMemo(
    () =>
      new Map(
        isGeneral
          ? workspaces
              .filter((workspace) => workspace.id !== GENERAL_WORKSPACE_ID)
              .map((workspace) => [workspace.id, workspace])
          : []
      ),
    [isGeneral, workspaces]
  )
  const hasFilters = Boolean(
    filters.query.trim() ||
    filters.statuses.length ||
    filters.priorities.length ||
    filters.tagIds.length ||
    filters.duePresets.length ||
    filters.dueFrom ||
    filters.dueTo ||
    filters.estimateMin.trim() ||
    filters.estimateMax.trim() ||
    filters.trackedMin.trim() ||
    filters.trackedMax.trim()
  )

  useEffect(() => {
    let alive = true
    void apiData.storage
      .get(TASK_COLLAPSED_GROUPS_STORAGE_KEY)
      .then((value) => {
        if (alive && Array.isArray(value))
          setCollapsedGroups(
            new Set(value.filter((item): item is string => typeof item === 'string'))
          )
      })
      .catch((cause) => {
        if (alive)
          setError(
            cause instanceof Error ? cause.message : tr('taskWorkspace.naoFoiPossivelSalvarO')
          )
      })
    return () => {
      alive = false
    }
  }, [])

  function markTasksEntering(ids: string[]): void {
    if (!ids.length) return
    setEnteringTaskIds((current) => new Set([...current, ...ids]))
    window.setTimeout(() => {
      setEnteringTaskIds((current) => {
        const next = new Set(current)
        ids.forEach((id) => next.delete(id))
        return next
      })
    }, TASK_ENTER_CLEANUP_MS)
  }

  function clearTaskAnimation(ids: string[]): void {
    setEnteringTaskIds((current) => {
      const next = new Set(current)
      ids.forEach((id) => next.delete(id))
      return next
    })
    setExitingTaskIds((current) => {
      const next = new Set(current)
      ids.forEach((id) => next.delete(id))
      return next
    })
  }

  async function animateTaskRemoval(ids: string[]): Promise<void> {
    if (!ids.length) return
    setEnteringTaskIds((current) => {
      const next = new Set(current)
      ids.forEach((id) => next.delete(id))
      return next
    })
    setExitingTaskIds((current) => new Set([...current, ...ids]))
    await new Promise((resolve) => window.setTimeout(resolve, TASK_REMOVE_WAIT_MS))
  }

  useEffect(() => {
    let cancelled = false
    apiData.statuses
      .list()
      .then((nextStatuses) => {
        if (cancelled) return
        setCachedStatuses(nextStatuses)
        setStatuses(nextStatuses)
      })
      .catch(() => {
        if (!cancelled) setStatuses([])
      })
    apiData.tags
      .list()
      .then((nextTags) => {
        if (cancelled) return
        setCachedTags(nextTags)
        setTags(nextTags)
      })
      .catch((loadError: unknown) => {
        if (!cancelled)
          setError(
            loadError instanceof Error
              ? loadError.message
              : tr('taskWorkspace.naoFoiPossivelCarregarAs')
          )
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    const interval = window.setInterval(() => setCurrentTime(Date.now()), 1000)
    return () => window.clearInterval(interval)
  }, [])

  useEffect(() => {
    let cancelled = false
    const trackerVersion = trackerMutationRef.current
    apiData.tracker
      .get()
      .then((nextTracker) => {
        if (cancelled || trackerVersion !== trackerMutationRef.current) return
        setCachedTracker(nextTracker)
        setTracker(nextTracker)
      })
      .catch((loadError: unknown) => {
        if (!cancelled)
          setError(
            loadError instanceof Error
              ? loadError.message
              : tr('taskWorkspace.naoFoiPossivelCarregarO')
          )
      })
    return () => {
      cancelled = true
    }
  }, [])

  function updateOrganization(next: TaskOrganization): void {
    setOrganization(next)
    void save({ ...preferences, taskOrganization: next })
  }

  async function toggleTaskGroup(name: string): Promise<void> {
    const next = new Set(collapsedGroups)
    if (next.has(name)) next.delete(name)
    else next.add(name)
    try {
      await apiData.storage.set(TASK_COLLAPSED_GROUPS_STORAGE_KEY, [...next])
      setCollapsedGroups(next)
    } catch (storageError) {
      setError(
        storageError instanceof Error
          ? storageError.message
          : tr('taskWorkspace.naoFoiPossivelSalvarO')
      )
    }
  }

  async function toggleTracker(taskId: string, active: boolean): Promise<void> {
    if (trackerBusy) return
    setTrackerBusy(true)
    try {
      commitTracker(await (active ? apiData.tracker.pause(taskId) : apiData.tracker.start(taskId)))
      setCurrentTime(Date.now())
      setError('')
    } catch (trackerError) {
      setError(
        trackerError instanceof Error
          ? trackerError.message
          : tr('taskWorkspace.naoFoiPossivelAtualizarO')
      )
    } finally {
      setTrackerBusy(false)
    }
  }

  useEffect(() => {
    let ignore = false
    let version = 0
    function refreshTasks(announceNewTasks = false): void {
      const requestVersion = ++version
      const mutationVersion = mutationVersionRef.current
      void apiData.tasks
        .listView(workspaceId)
        .then((loadedTasks) => {
          if (ignore || requestVersion !== version) return
          if (mutationVersion !== mutationVersionRef.current) return
          if (announceNewTasks) {
            const existingIds = new Set(tasksRef.current.map((task) => task.id))
            const addedIds = loadedTasks
              .filter((task) => !existingIds.has(task.id))
              .map((task) => task.id)
            if (addedIds.length) {
              markTasksEntering(addedIds)
              playUiSound('newTask')
            }
          }
          commitTasks(loadedTasks)
          setCurrentTime(Date.now())
          setError('')
        })
        .catch((loadError: unknown) => {
          if (ignore || requestVersion !== version) return
          setError(
            loadError instanceof Error
              ? loadError.message
              : tr('taskBlock.naoFoiPossivelCarregarAs')
          )
        })
        .finally(() => {
          if (!ignore && requestVersion === version) setIsLoading(false)
        })
    }
    const unsubscribe = window.api.app.onRoutineTasksCreated(() => refreshTasks(true))
    // Tarefas editadas de dentro de um mural.
    const reload = (): void => refreshTasks()
    window.addEventListener(TASKS_CHANGED_EVENT, reload)
    refreshTasks()
    return () => {
      ignore = true
      unsubscribe()
      window.removeEventListener(TASKS_CHANGED_EVENT, reload)
    }
  }, [workspaceId])

  async function createTask(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    try {
      const task = await apiData.tasks.create({ title: newTitle }, workspaceId)
      updateTasks((current) => [...current, task])
      markTasksEntering([task.id])
      setNewTitle('')
      setError('')
      playUiSound('newTask')
    } catch (createError) {
      setError(
        createError instanceof Error
          ? createError.message
          : tr('taskWorkspace.naoFoiPossivelCriarA')
      )
    }
  }

  async function updateTask(task: Task, operation: () => Promise<Task>): Promise<boolean> {
    try {
      const updatedTask = await operation()
      updateTasks((current) => current.map((item) => (item.id === task.id ? updatedTask : item)))
      setError('')
      return true
    } catch (updateError) {
      setError(
        updateError instanceof Error
          ? updateError.message
          : tr('taskWorkspace.naoFoiPossivelAtualizarA')
      )
      return false
    }
  }

  async function moveTask(task: Task, destinationWorkspaceId: string): Promise<void> {
    await apiData.tasks.move(task.id, destinationWorkspaceId)
    updateTasks((current) =>
      isGeneral
        ? current.map((item) =>
            item.id === task.id ? { ...item, workspaceId: destinationWorkspaceId } : item
          )
        : current.filter((item) => item.id !== task.id)
    )
    invalidateCachedWorkspace(destinationWorkspaceId)
    prefetchWorkspace(destinationWorkspaceId)
    setCachedTracker(tracker)
    const destination = workspaces.find((workspace) => workspace.id === destinationWorkspaceId)
    setSelectedTask(null)
    setError('')
    moveNoticeIdRef.current += 1
    setMoveNotice({
      id: moveNoticeIdRef.current,
      message: tr('taskWorkspace.tarefaMovidaPara', {
        v: destination?.name ?? tr('taskWorkspace.outroWorkspace')
      })
    })
  }

  async function removeTask(task: Task): Promise<void> {
    await animateTaskRemoval([task.id])
    try {
      await apiData.tasks.delete(task.id)
      updateTasks((current) => current.filter((item) => item.id !== task.id))
      setError('')
    } catch (deleteError) {
      setError(
        deleteError instanceof Error
          ? deleteError.message
          : tr('taskWorkspace.naoFoiPossivelExcluirA')
      )
    } finally {
      clearTaskAnimation([task.id])
    }
  }

  async function removeTaskGroup(groupTasks: Task[]): Promise<void> {
    await animateTaskRemoval(groupTasks.map((task) => task.id))
    const results = await Promise.allSettled(
      groupTasks.map((task) => apiData.tasks.delete(task.id))
    )
    const deletedIds = new Set<string>()
    const failures: unknown[] = []
    results.forEach((result, index) => {
      if (result.status === 'fulfilled') deletedIds.add(groupTasks[index].id)
      else failures.push(result.reason)
    })
    if (deletedIds.size) {
      updateTasks((current) => current.filter((task) => !deletedIds.has(task.id)))
    }
    if (failures.length) {
      const firstError = failures[0]
      const detail = firstError instanceof Error ? ` ${firstError.message}` : ''
      setError(
        tr('taskWorkspace.naoFoiPossivelExcluirDe', {
          count: failures.length,
          count2: groupTasks.length,
          detail
        })
      )
    } else {
      setError('')
    }
    clearTaskAnimation(groupTasks.map((task) => task.id))
  }

  function renderTaskRow(task: Task): React.JSX.Element {
    return (
      <TaskRow
        key={task.id}
        task={task}
        entering={enteringTaskIds.has(task.id)}
        exiting={exitingTaskIds.has(task.id)}
        currentTime={currentTime}
        onUpdate={(operation) => updateTask(task, operation)}
        onDelete={() => setPendingDelete({ kind: 'task', task })}
        onOpenDetails={() => setSelectedTask(task)}
        statuses={statuses}
        trackerActive={tracker.active?.taskId === task.id}
        trackerStartedAt={tracker.active?.taskId === task.id ? tracker.active.startedAt : null}
        trackedSeconds={tracker.totals[task.id] ?? 0}
        onTrackerToggle={(taskId, active) => void toggleTracker(taskId, active)}
        trackerDisabled={trackerBusy}
      />
    )
  }

  const workspace = (
    <div className="task-workspace">
      <div className="section-caption-row task-section-heading">
        <div>
          <p className="subheading-description">
            {hasFilters
              ? tr('taskWorkspace.deTarefas', { count: filteredTasks.length, count2: tasks.length })
              : `${tasks.length} ${tasks.length === 1 ? tr('profileDiffView.tarefa') : tr('kanbanBoard.tarefas')}`}
          </p>
        </div>
        <div className="task-heading-actions">
          <Button variant="outline" type="button" onClick={() => setShowTemplates(true)}>
            <PanelsTopLeft size={14} /> {tr('taskWorkspace.modelos')}
          </Button>
          <div
            className="task-view-selector"
            role="group"
            aria-label={tr('taskWorkspace.visualizacaoDasTarefas')}
          >
            {[
              { id: 'list' as const, label: tr('boardTypes.lista'), icon: ListTodo },
              { id: 'table' as const, label: tr('boardTypes.tabela'), icon: Table2 },
              { id: 'kanban' as const, label: 'Kanban', icon: Columns3 },
              { id: 'gantt' as const, label: 'Gantt', icon: ChartGantt }
            ].map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                className={`task-view-button${activeView === id ? ' active' : ''}`}
                aria-label={label}
                aria-pressed={activeView === id}
                title={label}
                onClick={() => {
                  if (!onViewChange) setLocalView(id)
                  onViewChange?.(id)
                }}
              >
                <Icon size={14} strokeWidth={1.8} />
                <span>{label}</span>
              </button>
            ))}
          </div>
          <div className="task-organization" aria-label={tr('taskWorkspace.ordenacaoEAgrupamento')}>
            <SelectPicker
              label={tr('taskWorkspace.ordenarPor')}
              value={organization.field}
              options={[
                { value: 'title', label: tr('taskDetailsDialog.titulo') },
                { value: 'priority', label: tr('taskDetailsDialog.prioridade') },
                { value: 'startAt', label: tr('taskWorkspace.dataDeInicio') },
                { value: 'dueAt', label: tr('taskWorkspace.dataDeConclusao') },
                { value: 'estimatedSeconds', label: tr('taskDetailsDialog.estimativa') },
                { value: 'tracked', label: tr('taskFilters.tempoGasto3') },
                { value: 'createdAt', label: tr('taskWorkspace.criacao') }
              ]}
              onChange={(field) =>
                updateOrganization({ ...organization, field: field as TaskOrganization['field'] })
              }
            />
            <Button
              variant="ghost"
              className="task-sort-direction"
              type="button"
              aria-label={
                organization.direction === 'asc'
                  ? tr('taskWorkspace.ordenacaoCrescente')
                  : tr('taskWorkspace.ordenacaoDecrescente')
              }
              title={
                organization.direction === 'asc'
                  ? tr('taskWorkspace.crescente')
                  : tr('taskWorkspace.decrescente')
              }
              onClick={() =>
                updateOrganization({
                  ...organization,
                  direction: organization.direction === 'asc' ? 'desc' : 'asc'
                })
              }
            >
              {organization.direction === 'asc' ? (
                <ArrowUpWideNarrow size={15} />
              ) : (
                <ArrowDownWideNarrow size={15} />
              )}
            </Button>
            <SelectPicker
              label={tr('taskWorkspace.agruparTarefas')}
              value={groupBy}
              options={[
                { value: 'none', label: tr('taskWorkspace.semAgrupamento') },
                { value: 'status', label: 'Status' },
                { value: 'tag', label: 'Tag' },
                { value: 'priority', label: tr('taskDetailsDialog.prioridade') },
                ...(isGeneral ? [{ value: 'workspace', label: 'Workspace' }] : [])
              ]}
              onChange={(value) =>
                updateOrganization({
                  ...organization,
                  groupBy: value as TaskOrganization['groupBy']
                })
              }
            />
            {(organization.field !== DEFAULT_TASK_ORGANIZATION.field ||
              organization.direction !== DEFAULT_TASK_ORGANIZATION.direction ||
              organization.groupBy !== DEFAULT_TASK_ORGANIZATION.groupBy) && (
              <Button
                variant="ghost"
                className="task-organization-reset"
                type="button"
                onClick={() => updateOrganization({ ...DEFAULT_TASK_ORGANIZATION })}
              >
                {tr('taskWorkspace.redefinir')}
              </Button>
            )}
          </div>
        </div>
      </div>

      <TaskFilters value={filters} onChange={setFilters} statuses={statuses} tags={tags}>
        <form className="task-create-form" onSubmit={createTask}>
          <CirclePlus size={17} aria-hidden="true" />
          <Input
            aria-label={tr('taskWorkspace.tituloDaNovaTarefa')}
            maxLength={MAX_TASK_TITLE_LENGTH}
            placeholder={tr('taskWorkspace.adicionarUmaTarefa')}
            required
            value={newTitle}
            onChange={(event) => setNewTitle(event.target.value)}
          />
          <Button
            variant="outline"
            className="create-task-button"
            type="submit"
            data-sound="dedicated"
            disabled={!newTitle.trim()}
          >
            {tr('statusSettings.adicionar')}
          </Button>
        </form>
      </TaskFilters>

      {error && !selectedTask && (
        <p className="task-error" role="alert">
          {error}
        </p>
      )}

      <div className="task-list" aria-live="polite" ref={taskListRef}>
        {isLoading ? (
          <p className="task-list-message">{tr('taskWorkspace.carregandoTarefas')}</p>
        ) : tasks.length === 0 && activeView !== 'kanban' && activeView !== 'gantt' ? (
          <div className="task-empty-state">
            <span className="empty-icon">
              <Check size={19} />
            </span>
            <div>
              <h3>{tr('taskWorkspace.nenhumaTarefaNesteWorkspace')}</h3>
              <p>{tr('taskWorkspace.adicioneUmaTarefaAcimaPara')}</p>
            </div>
          </div>
        ) : filteredTasks.length === 0 &&
          !((activeView === 'kanban' || activeView === 'gantt') && tasks.length === 0) ? (
          <div className="task-filter-empty">
            <div>
              <h3>{tr('taskWorkspace.nenhumaTarefaEncontrada')}</h3>
              <p>{tr('taskWorkspace.ajusteOuLimpeOsFiltros')}</p>
            </div>
            <Button
              variant="outline"
              type="button"
              onClick={() => setFilters({ ...EMPTY_TASK_FILTERS })}
            >
              {tr('taskFilters.limparFiltros')}
            </Button>
          </div>
        ) : activeView === 'table' ? (
          <TaskTable
            tasks={organizedTasks}
            enteringTaskIds={enteringTaskIds}
            exitingTaskIds={exitingTaskIds}
            groups={taskGroups}
            grouped={groupBy !== 'none'}
            field={organization.field}
            direction={organization.direction}
            onSort={(field) =>
              updateOrganization({
                field,
                direction:
                  organization.field === field
                    ? organization.direction === 'asc'
                      ? 'desc'
                      : 'asc'
                    : 'asc',
                groupBy: organization.groupBy
              })
            }
            onStatusChange={(task, status) =>
              void updateTask(task, () => apiData.tasks.setStatus(task.id, status))
            }
            onOpenDetails={(task) => setSelectedTask(task)}
            onDelete={(task) => setPendingDelete({ kind: 'task', task })}
            onDeleteGroup={(groupName, groupTasks) =>
              setPendingDelete({ kind: 'group', groupName, tasks: groupTasks })
            }
            statuses={statuses}
            tracker={tracker}
            currentTime={currentTime}
            onTrackerToggle={(taskId, active) => void toggleTracker(taskId, active)}
            trackerDisabled={trackerBusy}
            collapsedGroups={collapsedGroups}
            onToggleGroup={toggleTaskGroup}
          />
        ) : activeView === 'kanban' ? (
          <KanbanBoard
            tasks={organizedTasks}
            groups={groupBy === 'none' || groupBy === 'status' ? undefined : taskGroups}
            collapsedGroups={collapsedGroups}
            onToggleGroup={toggleTaskGroup}
            enteringTaskIds={enteringTaskIds}
            statuses={statuses}
            currentTime={currentTime}
            onMoveTask={(task, status) =>
              void updateTask(task, () => apiData.tasks.setStatus(task.id, status))
            }
            onOpenDetails={(task) => setSelectedTask(task)}
          />
        ) : activeView === 'gantt' ? (
          <GanttBoard
            tasks={organizedTasks}
            groups={groupBy === 'none' ? undefined : taskGroups}
            collapsedGroups={collapsedGroups}
            onToggleGroup={toggleTaskGroup}
            statuses={statuses}
            onUpdateTask={(task, dates) =>
              updateTask(task, () => apiData.tasks.update(task.id, { title: task.title, ...dates }))
            }
            onUpdateStatus={(task, status) =>
              updateTask(task, () => apiData.tasks.setStatus(task.id, status))
            }
            onOpenDetails={(task) => setSelectedTask(task)}
          />
        ) : groupBy !== 'none' ? (
          taskGroups.map((group) => (
            <section
              className="task-status-group"
              key={group.id}
              aria-label={tr('taskWorkspace.grupo', { name: group.name })}
            >
              <h3 className="task-status-group-heading">
                <button
                  type="button"
                  className="task-status-group-toggle"
                  aria-expanded={!collapsedGroups.has(group.id)}
                  onClick={() => toggleTaskGroup(group.id)}
                >
                  {collapsedGroups.has(group.id) ? (
                    <ChevronRight size={14} aria-hidden="true" />
                  ) : (
                    <ChevronDown size={14} aria-hidden="true" />
                  )}
                  <span>{group.name}</span>
                  <span className="task-status-group-count">{group.tasks.length}</span>
                </button>
                <Button
                  variant="ghost"
                  className="task-group-delete"
                  type="button"
                  iconOnly
                  aria-label={tr('taskTable.excluirTodasAsTarefasDo', { name: group.name })}
                  title={tr('taskTable.excluirTarefasDesteAgrupamento')}
                  onClick={() =>
                    setPendingDelete({
                      kind: 'group',
                      groupName: group.name,
                      tasks: group.tasks
                    })
                  }
                >
                  <Trash2 size={14} aria-hidden="true" />
                </Button>
              </h3>
              {!collapsedGroups.has(group.id) && group.tasks.map(renderTaskRow)}
            </section>
          ))
        ) : (
          organizedTasks.map(renderTaskRow)
        )}
      </div>
      {selectedTask && (
        <TaskDetailsDialog
          workspaceId={selectedTask.workspaceId}
          workspaces={workspaces}
          task={selectedTask}
          statuses={statuses}
          trackerActive={tracker.active?.taskId === selectedTask.id}
          trackerStartedAt={
            tracker.active?.taskId === selectedTask.id ? tracker.active.startedAt : null
          }
          trackedSeconds={tracker.totals[selectedTask.id] ?? 0}
          currentTime={currentTime}
          onTrackerToggle={(taskId, active) => void toggleTracker(taskId, active)}
          trackerDisabled={trackerBusy}
          trackerUnavailable={Boolean(
            statuses.find((status) => status.name === selectedTask.status)?.isCompleted ||
            statuses.find((status) => status.name === selectedTask.status)?.isCancelled
          )}
          trackerRunning={tracker.active !== null}
          onTimeMutation={async (operation) => {
            setTrackerBusy(true)
            try {
              commitTracker(await operation())
              setCurrentTime(Date.now())
            } finally {
              setTrackerBusy(false)
            }
          }}
          tags={tags}
          error={error}
          onOpenAppearance={onOpenAppearance}
          onRefresh={async () => {
            const refreshed = await apiData.tasks.listView(workspaceId)
            commitTasks(refreshed)
            invalidateOtherViews()
            setSelectedTask(refreshed.find((item) => item.id === selectedTask.id) ?? null)
          }}
          onClose={() => setSelectedTask(null)}
          onSave={async (input) => {
            const saved = await updateTask(selectedTask, () =>
              apiData.tasks.update(selectedTask.id, input)
            )
            if (saved) setSelectedTask(null)
            return saved
          }}
          onSaveAsTemplate={async (input: SaveTaskTemplateInput) => {
            await apiData.templates.save(input)
          }}
          onMove={(destinationWorkspaceId) => moveTask(selectedTask, destinationWorkspaceId)}
        />
      )}
      {showTemplates && (
        <TaskTemplatesDialog
          workspaceId={workspaceId}
          tags={tags}
          onClose={() => setShowTemplates(false)}
          onCreated={(task) => {
            updateTasks((current) => [...current, task])
            markTasksEntering([task.id])
            setShowTemplates(false)
            setError('')
            playUiSound('newTask')
          }}
        />
      )}
      {pendingDelete && (
        <ConfirmationDialog
          title={
            pendingDelete.kind === 'task'
              ? tr('taskWorkspace.excluirTarefa')
              : tr('taskWorkspace.excluirAgrupamento')
          }
          message={
            pendingDelete.kind === 'task'
              ? tr('taskWorkspace.excluirPermanentementeOMuralDela', {
                  title: pendingDelete.task.title
                })
              : tr('taskWorkspace.excluirPermanentementeDoAgrupamentoJunto', {
                  count: pendingDelete.tasks.length,
                  v:
                    pendingDelete.tasks.length === 1
                      ? tr('profileDiffView.tarefa')
                      : tr('kanbanBoard.tarefas'),
                  groupName: pendingDelete.groupName
                })
          }
          confirmLabel={
            pendingDelete.kind === 'task'
              ? tr('taskWorkspace.excluirTarefa2')
              : tr('taskWorkspace.excluirTarefas')
          }
          onCancel={() => setPendingDelete(null)}
          onConfirm={() => {
            const deletion = pendingDelete
            setPendingDelete(null)
            if (deletion.kind === 'task') void removeTask(deletion.task)
            else void removeTaskGroup(deletion.tasks)
          }}
        />
      )}
    </div>
  )

  return (
    <TaskOriginContext.Provider value={originNames}>
      {renderHeader?.({
        tasks,
        statuses,
        currentTime,
        isLoading,
        overdueOnly: filters.duePresets.includes('overdue'),
        onToggleOverdue: () =>
          setFilters({
            ...filters,
            duePresets: filters.duePresets.includes('overdue') ? [] : ['overdue']
          })
      })}
      {workspace}
      {moveNotice && (
        <AppToast
          key={moveNotice.id}
          className="sync-copy-toast"
          onClose={() => setMoveNotice(null)}
        >
          <Check size={17} aria-hidden="true" />
          <span>{moveNotice.message}</span>
          <Button
            type="button"
            variant="ghost"
            iconOnly
            aria-label={tr('reloadNotice.fecharAviso')}
            onClick={() => setMoveNotice(null)}
          >
            <X size={15} />
          </Button>
        </AppToast>
      )}
    </TaskOriginContext.Provider>
  )
}
