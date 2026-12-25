import { COMMON_TEXT } from '../config/texts'
import { emptyContent, copyTemplate, withBoard } from '../features/tasks/templateContent'
import { TaskBoard } from '../features/board/TaskBoard'
import {
  MAX_ROUTINE_NAME_LENGTH,
  MAX_ROUTINE_DESCRIPTION_LENGTH,
  MAX_TASK_TITLE_LENGTH,
  DEFAULT_SCHEDULE_TIME
} from '../../../shared/config'
import { data as apiData } from '../api/data'
import { createElement, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowDown,
  ArrowUp,
  Bell,
  BookOpen,
  Briefcase,
  CalendarDays,
  Camera,
  CalendarClock,
  ClipboardList,
  Clock3,
  Code2,
  Coffee,
  Copy,
  Dumbbell,
  Edit3,
  GraduationCap,
  Heart,
  Home,
  Laptop,
  ListChecks,
  Moon,
  Music2,
  Pause,
  PawPrint,
  Plane,
  Play,
  Plus,
  ShieldCheck,
  Search,
  ShoppingCart,
  Sprout,
  Sun,
  Target,
  Trash2,
  Utensils,
  Wallet,
  Network
} from 'lucide-react'
import { ConfirmationDialog } from '../components/ConfirmationDialog'
import type {
  RoutineFrequencyUnit,
  RoutineItem,
  TaskPriority,
  TaskRoutine,
  TaskTemplate,
  TaskTemplateContent,
  Tag
} from '../../../shared/task'
import {
  Button,
  Checkbox,
  DateTimePicker,
  IconPicker,
  Input,
  NumberInput,
  SelectPicker,
  TagMultiSelect,
  TimePicker,
  Textarea
} from '../components/ui'
import { usePreferences, usePriorityLabel } from '../features/settings/preferencesContext'
import { PRIORITIES } from '../../../shared/preferences'
import { MarkdownDescription } from '../features/tasks/MarkdownDescription'
import { TemplateDateFields } from '../features/tasks/TemplateDateFields'
import {
  toLocalDateTime,
  formatDateTime,
  formatEstimate,
  parseDuration
} from '../features/tasks/taskUtils'
import { useWorkspaces } from '../features/workspaces/workspaceContext'
import { WorkspaceIconGlyph } from '../features/workspaces/workspaceIcons'
import type { WorkspaceSummary } from '../../../shared/workspace'
import { displayName, tr } from '../../../shared/i18n'

const unitOptions = [
  { value: 'minutes', label: tr('autoBackupSettings.minutos') },
  { value: 'hours', label: tr('autoBackupSettings.horas') },
  { value: 'days', label: tr('autoBackupSettings.dias') },
  { value: 'weekdays', label: tr('routinesPage.diasDaSemana') }
]
const weekDays = [
  { value: 0, label: tr('routinesPage.domingo') },
  { value: 1, label: 'Segunda-feira' },
  { value: 2, label: tr('routinesPage.tercaFeira') },
  { value: 3, label: 'Quarta-feira' },
  { value: 4, label: 'Quinta-feira' },
  { value: 5, label: 'Sexta-feira' },
  { value: 6, label: tr('routinesPage.sabado') }
]
const routineIconOptions = [
  { value: 'CalendarDays', label: tr('routinesPage.calendario'), icon: CalendarDays },
  { value: 'Briefcase', label: tr('workspaceIconMap.trabalho'), icon: Briefcase },
  { value: 'BookOpen', label: tr('routinesPage.leituraEEstudos'), icon: BookOpen },
  { value: 'Heart', label: tr('routinesPage.saudeEBemEstar'), icon: Heart },
  { value: 'Dumbbell', label: tr('workspaceIconMap.exercicios'), icon: Dumbbell },
  { value: 'GraduationCap', label: tr('routinesPage.aprendizado'), icon: GraduationCap },
  { value: 'Home', label: tr('workspaceIconMap.casa'), icon: Home },
  { value: 'ShoppingCart', label: tr('routinesPage.compras'), icon: ShoppingCart },
  { value: 'Code2', label: tr('workspaceIconMap.programacao'), icon: Code2 },
  { value: 'Coffee', label: tr('workspaceIconMap.pausa'), icon: Coffee },
  { value: 'Sprout', label: tr('routinesPage.plantas'), icon: Sprout },
  { value: 'Plane', label: tr('workspaceIconMap.viagem'), icon: Plane },
  { value: 'Wallet', label: tr('workspaceIconMap.financas'), icon: Wallet },
  { value: 'ListChecks', label: 'Checklist', icon: ListChecks },
  { value: 'Bell', label: tr('routinesPage.lembretes'), icon: Bell },
  { value: 'Laptop', label: tr('routinesPage.computador'), icon: Laptop },
  { value: 'Sun', label: tr('routinesPage.manha'), icon: Sun },
  { value: 'Moon', label: tr('routinesPage.noite'), icon: Moon },
  { value: 'Target', label: tr('workspaceIconMap.metas'), icon: Target },
  { value: 'ClipboardList', label: tr('routinesPage.organizacao'), icon: ClipboardList },
  { value: 'Music2', label: tr('routinesPage.musica'), icon: Music2 },
  { value: 'Utensils', label: tr('routinesPage.refeicoes'), icon: Utensils },
  { value: 'ShieldCheck', label: tr('routinesPage.seguranca'), icon: ShieldCheck },
  { value: 'PawPrint', label: 'Pets', icon: PawPrint },
  { value: 'Camera', label: tr('routinesPage.fotografia'), icon: Camera }
]
const routineIconMap = new Map(routineIconOptions.map((option) => [option.value, option.icon]))

function frequencyLabel(item: RoutineItem): string {
  if (item.frequency === 'once') return tr('routinesPage.umaVez')
  if (item.unit === 'days')
    return tr('routinesPage.aCadaAs', {
      interval: item.interval,
      v: item.interval === 1 ? tr('taskTemplatesDialog.dia') : tr('taskTemplatesDialog.dias'),
      dailyTime: item.dailyTime
    })
  if (item.unit === 'weekdays') {
    const selectedDays = weekDays
      .filter((day) => (item.weekdays ?? []).includes(day.value))
      .map((day) => day.label)
      .join(', ')
    return tr('routinesPage.as', {
      v: selectedDays || tr('routinesPage.diasNaoDefinidos'),
      dailyTime: item.dailyTime
    })
  }
  const unit =
    item.unit === 'hours'
      ? item.interval === 1
        ? tr('ui.hora3')
        : tr('taskReminderSettings.horas')
      : item.interval === 1
        ? tr('taskReminderSettings.minuto')
        : tr('ui.minutos')
  return tr('routinesPage.aCada', { interval: item.interval, unit })
}

function formatTimeUntil(value: string, now = Date.now()): string {
  const remainingMinutes = Math.max(0, Math.ceil((new Date(value).getTime() - now) / 60_000))
  if (remainingMinutes === 0) return tr('routinesPage.agora')

  const days = Math.floor(remainingMinutes / 1_440)
  const hours = Math.floor((remainingMinutes % 1_440) / 60)
  const minutes = remainingMinutes % 60
  const parts: string[] = []
  if (days)
    parts.push(
      `${days} ${days === 1 ? tr('taskTemplatesDialog.dia') : tr('taskTemplatesDialog.dias')}`
    )
  if (hours && parts.length < 2)
    parts.push(`${hours} ${hours === 1 ? tr('ui.hora3') : tr('taskReminderSettings.horas')}`)
  if (minutes && parts.length < 2)
    parts.push(`${minutes} ${minutes === 1 ? tr('taskReminderSettings.minuto') : tr('ui.minutos')}`)
  return tr('common.inTime', { time: parts.join(` ${tr('common.and')} `) })
}

function getNextRoutineActivity(routine: TaskRoutine): { title: string; at: string } | null {
  if (routine.setupPending || (routine.status !== 'active' && routine.status !== 'waiting')) {
    return null
  }

  const nextItem = routine.items
    .filter(
      (item) =>
        (item.status === 'active' || item.status === 'failed') &&
        item.nextRunAt &&
        Number.isFinite(new Date(item.nextRunAt).getTime())
    )
    .sort(
      (first, second) =>
        new Date(first.nextRunAt!).getTime() - new Date(second.nextRunAt!).getTime()
    )[0]

  return nextItem?.nextRunAt ? { title: nextItem.content.title, at: nextItem.nextRunAt } : null
}

function routineStatusLabel(status: TaskRoutine['status']): string {
  return {
    active: tr('routinesPage.ativa'),
    waiting: tr('routinesPage.aguardandoInicio'),
    paused: tr('routinesPage.pausada'),
    ended: tr('routinesPage.encerrada'),
    failed: tr('routinesPage.comFalha')
  }[status]
}

function itemStatusLabel(status: RoutineItem['status']): string {
  return {
    active: tr('routinesPage.ativo'),
    paused: tr('taskTimeSection.pausado'),
    ended: tr('routinesPage.encerrado'),
    failed: tr('routinesPage.comFalha')
  }[status]
}

export function RoutinesPage(): React.JSX.Element {
  const { preferences } = usePreferences()
  const { workspaces, activeWorkspaceId, refreshWorkspaces } = useWorkspaces()
  const humanDateOptions = {
    enabled: preferences.humanDateLabels,
    range: preferences.humanDateRange
  }
  const [routines, setRoutines] = useState<TaskRoutine[]>([])
  const [templates, setTemplates] = useState<TaskTemplate[]>([])
  const [tags, setTags] = useState<Tag[]>([])
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [sortBy, setSortBy] = useState('name')
  const [view, setView] = useState<'list' | 'routine' | 'items' | 'item'>('list')
  const [routineTarget, setRoutineTarget] = useState<TaskRoutine | null>(null)
  const [itemTarget, setItemTarget] = useState<RoutineItem | null>(null)
  const [pendingDeleteTask, setPendingDeleteTask] = useState<RoutineItem | null>(null)
  const [pendingDeleteRoutines, setPendingDeleteRoutines] = useState<TaskRoutine[] | null>(null)
  const [selectedRoutineIds, setSelectedRoutineIds] = useState<string[]>([])
  const [draftItems, setDraftItems] = useState<RoutineItem[]>([])
  const [routineName, setRoutineName] = useState('')
  const [routineWorkspaceId, setRoutineWorkspaceId] = useState('')
  const [routineIcon, setRoutineIcon] = useState('CalendarDays')
  const [routineDescription, setRoutineDescription] = useState('')
  const [startsAt, setStartsAt] = useState('')
  const [endsAt, setEndsAt] = useState('')
  const [runImmediately, setRunImmediately] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const refresh = useCallback(async (): Promise<void> => {
    const [nextRoutines, nextTemplates, nextTags] = await Promise.all([
      apiData.routines.list(),
      apiData.templates.list(),
      apiData.tags.list(),
      refreshWorkspaces()
    ])
    setRoutines(nextRoutines)
    setTemplates(nextTemplates)
    setTags(nextTags)
  }, [refreshWorkspaces])

  useEffect(() => {
    let cancelled = false
    Promise.all([
      apiData.routines.list(),
      apiData.templates.list(),
      apiData.tags.list(),
      refreshWorkspaces()
    ])
      .then(([nextRoutines, nextTemplates, nextTags]) => {
        if (cancelled) return
        setRoutines(nextRoutines)
        setTemplates(nextTemplates)
        setTags(nextTags)
      })
      .catch((cause: unknown) => {
        if (!cancelled)
          setError(
            cause instanceof Error ? cause.message : tr('routinesPage.naoFoiPossivelCarregarAs')
          )
      })
    return () => {
      cancelled = true
    }
  }, [refreshWorkspaces])

  useEffect(() => {
    const timer = window.setInterval(() => {
      void refresh().catch((cause: unknown) => {
        setError(
          cause instanceof Error ? cause.message : tr('routinesPage.naoFoiPossivelAtualizarAs')
        )
      })
    }, 60_000)
    return () => window.clearInterval(timer)
  }, [refresh])

  const visibleRoutines = useMemo(() => {
    const query = search.trim().toLocaleLowerCase('pt-BR')
    const filtered = routines.filter((routine) => {
      const matchesSearch =
        !query ||
        `${routine.name} ${routine.description} ${routine.items.map((item) => item.content.title).join(' ')}`
          .toLocaleLowerCase('pt-BR')
          .includes(query)
      const matchesStatus =
        statusFilter === 'all' ||
        (statusFilter === 'pending' ? routine.setupPending : routine.status === statusFilter)
      return matchesSearch && matchesStatus
    })

    return [...filtered].sort((first, second) => {
      if (sortBy === 'name-desc') {
        return second.name.localeCompare(first.name, 'pt-BR')
      }
      if (sortBy === 'starts-desc') {
        return new Date(second.startsAt).getTime() - new Date(first.startsAt).getTime()
      }
      if (sortBy === 'next') {
        const firstNext = getNextRoutineActivity(first)?.at ?? '9999-12-31T23:59:59.000Z'
        const secondNext = getNextRoutineActivity(second)?.at ?? '9999-12-31T23:59:59.000Z'
        return new Date(firstNext).getTime() - new Date(secondNext).getTime()
      }
      if (sortBy === 'tasks-desc') {
        return second.items.length - first.items.length
      }
      return first.name.localeCompare(second.name, 'pt-BR')
    })
  }, [routines, search, statusFilter, sortBy])
  const selectedRoutines = useMemo(
    () => routines.filter((routine) => selectedRoutineIds.includes(routine.id)),
    [routines, selectedRoutineIds]
  )
  const allVisibleRoutinesSelected =
    visibleRoutines.length > 0 &&
    visibleRoutines.every((routine) => selectedRoutineIds.includes(routine.id))

  function openNewRoutine(): void {
    setRoutineTarget(null)
    setRoutineName('')
    setRoutineWorkspaceId(activeWorkspaceId)
    setRoutineIcon('CalendarDays')
    setRoutineDescription('')
    setStartsAt(toLocalDateTime(new Date().toISOString()))
    setEndsAt('')
    setRunImmediately(false)
    setDraftItems([])
    setError('')
    setView('routine')
  }

  function openRoutine(routine: TaskRoutine, nextView: 'routine' | 'items' = 'routine'): void {
    setRoutineTarget(routine)
    setRoutineName(routine.name)
    setRoutineWorkspaceId(routine.workspaceId)
    setRoutineIcon(routine.icon && routineIconMap.has(routine.icon) ? routine.icon : 'CalendarDays')
    setRoutineDescription(routine.description)
    setStartsAt(toLocalDateTime(routine.startsAt))
    setEndsAt(toLocalDateTime(routine.endsAt))
    setRunImmediately(routine.runImmediately)
    setDraftItems(
      routine.items.map((item) => ({
        ...item,
        content: {
          ...item.content,
          tagIds: [...item.content.tagIds],
          subtasks: item.content.subtasks.map((subtask) => ({ ...subtask }))
        },
        weekdays: [...(item.weekdays ?? [])]
      }))
    )
    setError('')
    setView(nextView)
  }

  async function saveRoutineDetails(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (!startsAt) {
      setError(tr('routinesPage.informeADataEA'))
      return
    }
    if (!workspaces.some((workspace) => workspace.id === routineWorkspaceId)) {
      setError(tr('routinesPage.selecioneUmWorkspaceDisponivelPara'))
      return
    }
    setBusy(true)
    setError('')
    try {
      const startsAtIso = new Date(startsAt).toISOString()
      const endsAtIso = endsAt ? new Date(endsAt).toISOString() : null
      const isNew = routineTarget === null
      const saved = await apiData.routines.save({
        id: routineTarget?.id ?? crypto.randomUUID(),
        workspaceId: routineWorkspaceId,
        name: routineName,
        icon: routineIcon,
        description: routineDescription.trim(),
        startsAt: startsAtIso,
        endsAt: endsAtIso,
        runImmediately: isNew ? runImmediately : routineTarget.runImmediately,
        status: isNew ? 'paused' : routineTarget.status,
        setupPending: isNew || routineTarget.setupPending,
        items: draftItems
      })
      applySavedRoutine(saved)
      setView('items')
      await refresh()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : tr('routinesPage.naoFoiPossivelSalvarA'))
    } finally {
      setBusy(false)
    }
  }

  function openItem(item?: RoutineItem): void {
    setItemTarget(item ?? null)
    setError('')
    setView('item')
  }

  function applySavedRoutine(saved: TaskRoutine): void {
    setRoutineTarget(saved)
    setRoutineWorkspaceId(saved.workspaceId)
    setDraftItems(saved.items)
  }

  async function saveItem(item: RoutineItem): Promise<void> {
    if (!routineTarget) return
    const nextItems = draftItems.some((entry) => entry.id === item.id)
      ? draftItems.map((entry) => (entry.id === item.id ? item : entry))
      : [...draftItems, item]
    setBusy(true)
    setError('')
    try {
      const saved = await apiData.routines.save({ ...routineTarget, items: nextItems })
      applySavedRoutine(saved)
      setView('items')
      await refresh()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : tr('taskBlock.naoFoiPossivelSalvarA'))
    } finally {
      setBusy(false)
    }
  }

  // Mural aberto pela lista: grava só ao fechar, e apenas se mudou.
  const [boardItem, setBoardItem] = useState<RoutineItem | null>(null)
  const boardChange = useRef<TaskTemplateContent['board']>(undefined)

  function closeItemBoard(): void {
    const item = boardItem
    const board = boardChange.current
    boardChange.current = undefined
    setBoardItem(null)
    if (item && board !== undefined)
      void saveItem({ ...item, content: withBoard(item.content, board) })
  }

  async function removeItem(item: RoutineItem): Promise<void> {
    if (!routineTarget) return
    setBusy(true)
    setError('')
    try {
      const nextItems = draftItems.filter((entry) => entry.id !== item.id)
      const saved = await apiData.routines.save({ ...routineTarget, items: nextItems })
      applySavedRoutine(saved)
      await refresh()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : tr('routinesPage.naoFoiPossivelRemoverA'))
    } finally {
      setBusy(false)
    }
  }

  async function finishItemSetup(): Promise<void> {
    if (!routineTarget) return
    setBusy(true)
    setError('')
    try {
      if (routineTarget.setupPending) {
        const saved = await apiData.routines.save({
          ...routineTarget,
          setupPending: false,
          status: 'active'
        })
        setRoutineTarget(saved)
      }
      setView('list')
      await refresh()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : tr('routinesPage.naoFoiPossivelConcluirA'))
    } finally {
      setBusy(false)
    }
  }

  async function setRoutinePause(routine: TaskRoutine, paused: boolean): Promise<void> {
    setBusy(true)
    setError('')
    try {
      await apiData.routines.setPaused(routine.id, paused)
      await refresh()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : tr('routinesPage.naoFoiPossivelAtualizarA'))
    } finally {
      setBusy(false)
    }
  }

  async function setItemPause(item: RoutineItem, paused: boolean): Promise<void> {
    if (!routineTarget) return
    setBusy(true)
    setError('')
    try {
      const updated = await apiData.routines.setPaused(routineTarget.id, paused, item.id)
      setRoutineTarget(updated)
      setDraftItems(updated.items)
      await refresh()
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : tr('taskWorkspace.naoFoiPossivelAtualizarA')
      )
    } finally {
      setBusy(false)
    }
  }

  async function copyRoutine(routine: TaskRoutine): Promise<void> {
    setBusy(true)
    setError('')
    try {
      const now = new Date()
      const nowIso = now.toISOString()
      const suffix = tr('routinesPage.copia')
      const endsAt = routine.endsAt && new Date(routine.endsAt) > now ? routine.endsAt : null
      await apiData.routines.save({
        ...routine,
        id: crypto.randomUUID(),
        name: `${routine.name.slice(0, MAX_ROUTINE_NAME_LENGTH - suffix.length)}${suffix}`,
        startsAt: nowIso,
        endsAt,
        runImmediately: false,
        status: 'paused',
        setupPending: false,
        pausedItemStates: {},
        items: routine.items.map((item) => ({
          ...item,
          id: crypto.randomUUID(),
          status: 'paused',
          nextRunAt: null,
          addedAt: nowIso,
          content: {
            ...item.content,
            tagIds: [...item.content.tagIds],
            subtasks: item.content.subtasks.map(({ title }) => ({ title }))
          }
        }))
      })
      setSelectedRoutineIds([])
      await refresh()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : tr('routinesPage.naoFoiPossivelCopiarA'))
    } finally {
      setBusy(false)
    }
  }

  function toggleRoutineSelection(routineId: string, checked: boolean): void {
    setSelectedRoutineIds((current) =>
      checked ? [...new Set([...current, routineId])] : current.filter((id) => id !== routineId)
    )
  }

  function toggleVisibleRoutineSelection(checked: boolean): void {
    const visibleIds = new Set(visibleRoutines.map((routine) => routine.id))
    setSelectedRoutineIds((current) =>
      checked
        ? [...new Set([...current, ...visibleIds])]
        : current.filter((id) => !visibleIds.has(id))
    )
  }

  async function deleteSelectedRoutines(targets: TaskRoutine[]): Promise<void> {
    setBusy(true)
    setError('')
    try {
      const results = await Promise.allSettled(
        targets.map((routine) => apiData.routines.delete(routine.id))
      )
      const deletedIds = targets
        .filter((_, index) => {
          const result = results[index]
          return result.status === 'fulfilled' && result.value
        })
        .map((routine) => routine.id)
      const failedCount = results.length - deletedIds.length
      setSelectedRoutineIds((current) => current.filter((id) => !deletedIds.includes(id)))
      await refresh()
      if (failedCount > 0) {
        setError(
          failedCount === 1
            ? tr('routinesPage.naoFoiPossivelExcluirUma')
            : tr('routinesPage.naoFoiPossivelExcluirRotinas', { failedCount })
        )
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : tr('routinesPage.naoFoiPossivelExcluirAs'))
    } finally {
      setBusy(false)
    }
  }

  function moveDraftItem(index: number, offset: -1 | 1): void {
    setDraftItems((current) => {
      const nextIndex = index + offset
      if (nextIndex < 0 || nextIndex >= current.length) return current
      const next = [...current]
      ;[next[index], next[nextIndex]] = [next[nextIndex], next[index]]
      return next
    })
  }

  if (view === 'routine') {
    return (
      <section className="page-section routine-page routine-subpage">
        <header className="routine-subpage-heading">
          <Button data-sound="back" variant="ghost" onClick={() => setView('list')}>
            <ArrowLeft size={16} /> {tr('routinesPage.voltarParaRotinas')}
          </Button>
          <div className="routine-subpage-heading-copy">
            <p className="eyebrow">{tr('routinesPage.etapa1De2')}</p>
            <h1>
              {routineTarget ? tr('routinesPage.dadosDaRotina') : tr('routinesPage.criarRotina')}
            </h1>
            <p className="setting-description">{tr('routinesPage.definaONomeOIcone')}</p>
          </div>
          <div className="routine-step-indicator" aria-label="Etapa 1 de 2">
            <span className="active">1</span>
            <i />
            <span>2</span>
          </div>
        </header>
        <RoutineDetailsForm
          routineName={routineName}
          setRoutineName={setRoutineName}
          routineDescription={routineDescription}
          setRoutineDescription={setRoutineDescription}
          routineIcon={routineIcon}
          setRoutineIcon={setRoutineIcon}
          workspaces={workspaces}
          routineWorkspaceId={routineWorkspaceId}
          setRoutineWorkspaceId={setRoutineWorkspaceId}
          startsAt={startsAt}
          setStartsAt={setStartsAt}
          endsAt={endsAt}
          setEndsAt={setEndsAt}
          runImmediately={runImmediately}
          setRunImmediately={setRunImmediately}
          routineTarget={routineTarget}
          error={error}
          busy={busy}
          saveRoutineDetails={saveRoutineDetails}
          onCancel={() => setView('list')}
        />
      </section>
    )
  }

  if (view === 'items' && routineTarget) {
    return (
      <section className="page-section routine-page routine-subpage">
        <header className="routine-subpage-heading">
          <Button data-sound="back" variant="ghost" onClick={() => setView('list')}>
            <ArrowLeft size={16} /> {tr('routinesPage.voltarParaRotinas')}
          </Button>
          <div className="routine-subpage-heading-copy">
            <p className="eyebrow">{tr('routinesPage.etapa2De2', { routineName })}</p>
            <h1>{tr('routinesPage.tarefasDaRotina')}</h1>
            <p className="setting-description">{tr('routinesPage.cadaTarefaTemSeuProprio')}</p>
          </div>
          <div className="routine-step-indicator" aria-label="Etapa 2 de 2">
            <span className="completed">1</span>
            <i />
            <span className="active">2</span>
          </div>
        </header>
        <div className="routine-items-toolbar">
          <div>
            <h2>
              {draftItems.length}{' '}
              {draftItems.length === 1
                ? tr('routinesPage.tarefaConfigurada')
                : tr('routinesPage.tarefasConfiguradas')}
            </h2>
            <p>{tr('routinesPage.escolhaUmaTarefaEmBranco')}</p>
          </div>
          <Button onClick={() => openItem()} disabled={busy}>
            <Plus size={15} /> {tr('routinesPage.adicionarTarefa')}
          </Button>
        </div>
        {error && (
          <p className="setting-feedback error" role="alert">
            {error}
          </p>
        )}
        {draftItems.length === 0 ? (
          <div className="routine-items-empty routine-items-empty-large">
            <CalendarClock size={22} />
            <p>{tr('routinesPage.aindaNaoHaTarefasNesta')}</p>
            <span>{tr('routinesPage.vocePodeAdicionarTarefasAgora')}</span>
            <Button variant="outline" onClick={() => openItem()}>
              <Plus size={15} /> {tr('routinesPage.adicionarTarefa')}
            </Button>
          </div>
        ) : (
          <div className="routine-management-list">
            {draftItems.map((item, index) => (
              <article className="routine-management-item" key={item.id}>
                <div className="routine-draft-order">{index + 1}</div>
                <div className="routine-management-copy">
                  <div className="routine-item-title-row">
                    <h3>{item.content.title}</h3>
                    <span className={`routine-item-status routine-item-status-${item.status}`}>
                      {itemStatusLabel(item.status)}
                    </span>
                  </div>
                  <p>{frequencyLabel(item)}</p>
                  <span className="routine-next-run">
                    <Clock3 size={13} />
                    {item.status === 'ended'
                      ? tr('routinesPage.semProximasExecucoes')
                      : item.status === 'paused'
                        ? tr('routinesPage.pausada')
                        : tr('routinesPage.proxima', {
                            v: item.nextRunAt
                              ? formatDateTime(item.nextRunAt, humanDateOptions)
                              : tr('routinesPage.calculandoProximoHorario')
                          })}
                  </span>
                </div>
                <div className="routine-management-actions">
                  <Button
                    type="button"
                    variant="ghost"
                    iconOnly
                    aria-label={tr('routinesPage.moverParaCima', { title: item.content.title })}
                    disabled={index === 0}
                    onClick={() => moveDraftItem(index, -1)}
                  >
                    <ArrowUp size={14} />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    iconOnly
                    aria-label={tr('routinesPage.moverParaBaixo', { title: item.content.title })}
                    disabled={index === draftItems.length - 1}
                    onClick={() => moveDraftItem(index, 1)}
                  >
                    <ArrowDown size={14} />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    iconOnly
                    className={item.content.board ? 'has-board' : undefined}
                    aria-label={tr('taskBoard.muralDe', { title: item.content.title })}
                    title={tr('routinesPage.muralDasProximasTarefas')}
                    onClick={() => setBoardItem(item)}
                    disabled={busy || item.status === 'ended'}
                  >
                    <Network size={14} />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    aria-label={tr('routinesPage.editar', { title: item.content.title })}
                    onClick={() => openItem(item)}
                    disabled={busy || item.status === 'ended'}
                  >
                    <Edit3 size={14} /> {tr('boardCard.editar')}
                  </Button>
                  {item.status === 'paused' ? (
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => void setItemPause(item, false)}
                      disabled={busy}
                    >
                      <Play size={14} /> {tr('routinesPage.retomar')}
                    </Button>
                  ) : (
                    item.status !== 'ended' && (
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => void setItemPause(item, true)}
                        disabled={busy}
                      >
                        <Pause size={14} /> {tr('blocks.pausar')}
                      </Button>
                    )
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    iconOnly
                    aria-label={tr('routinesPage.remover', { title: item.content.title })}
                    onClick={() => setPendingDeleteTask(item)}
                    disabled={busy}
                  >
                    <Trash2 size={14} />
                  </Button>
                </div>
              </article>
            ))}
          </div>
        )}
        <footer className="routine-page-footer">
          <Button type="button" variant="ghost" onClick={() => setView('routine')}>
            {tr('routinesPage.editarDadosDaRotina')}
          </Button>
          <Button type="button" onClick={() => void finishItemSetup()} disabled={busy}>
            {routineTarget.setupPending
              ? draftItems.length === 0
                ? tr('routinesPage.ativarRotinaSemTarefas')
                : tr('routinesPage.concluirEAtivarRotina')
              : tr('ui.concluir')}
          </Button>
        </footer>
        {pendingDeleteTask && (
          <ConfirmationDialog
            title={tr('routinesPage.removerTarefaDaRotina')}
            message={tr('routinesPage.deixaraDeSerCriadaPor', {
              title: pendingDeleteTask.content.title
            })}
            confirmLabel={tr('routinesPage.removerTarefa')}
            onCancel={() => setPendingDeleteTask(null)}
            onConfirm={() => {
              const task = pendingDeleteTask
              setPendingDeleteTask(null)
              void removeItem(task)
            }}
          />
        )}
        {boardItem && (
          <TaskBoard
            draft={{
              title: boardItem.content.title,
              content: boardItem.content.board ?? null,
              onChange: (board) => {
                boardChange.current = board
              }
            }}
            onClose={closeItemBoard}
          />
        )}
      </section>
    )
  }

  if (view === 'item' && routineTarget) {
    return (
      <RoutineItemEditor
        item={itemTarget}
        templates={templates}
        tags={tags}
        onClose={() => setView('items')}
        onSave={saveItem}
      />
    )
  }

  return (
    <section className="page-section routine-page">
      <header className="page-heading routine-page-heading">
        <div>
          <p className="eyebrow">{tr('routinesPage.organizacao2')}</p>
          <h1>{tr('routinesPage.rotinas')}</h1>
          <p className="setting-description">
            {tr('routinesPage.agrupeTarefasAutomaticasEDefina')}
          </p>
        </div>
        <Button onClick={openNewRoutine}>
          <Plus size={16} /> {tr('routinesPage.novaRotina')}
        </Button>
      </header>
      {error && (
        <p className="setting-feedback error" role="alert">
          {error}
        </p>
      )}
      <div className="routine-list-toolbar">
        <label className="routine-search">
          <Search size={16} aria-hidden="true" />
          <Input
            type="search"
            aria-label={tr('routinesPage.buscarRotinasETarefas')}
            placeholder={tr('routinesPage.buscarRotinaOuTarefa')}
            value={search}
            onChange={(event) => {
              setSearch(event.target.value)
              setSelectedRoutineIds([])
            }}
          />
        </label>
        <div className="routine-filter-controls">
          <div className="routine-filter-field">
            <span>Status</span>
            <SelectPicker
              label={tr('routinesPage.filtrarRotinasPorStatus')}
              value={statusFilter}
              onChange={(value) => {
                setStatusFilter(value)
                setSelectedRoutineIds([])
              }}
              options={[
                { value: 'all', label: tr('routinesPage.todos') },
                { value: 'pending', label: tr('routinesPage.configuracaoPendente') },
                { value: 'active', label: tr('routinesPage.ativas') },
                { value: 'waiting', label: tr('routinesPage.aguardandoInicio') },
                { value: 'paused', label: tr('routinesPage.pausadas') },
                { value: 'ended', label: tr('routinesPage.encerradas') },
                { value: 'failed', label: tr('routinesPage.comFalha') }
              ]}
            />
          </div>
          <div className="routine-filter-field">
            <span>{tr('taskWorkspace.ordenarPor')}</span>
            <SelectPicker
              label={tr('routinesPage.ordenarRotinas')}
              value={sortBy}
              onChange={setSortBy}
              options={[
                { value: 'name', label: 'Nome (A–Z)' },
                { value: 'name-desc', label: 'Nome (Z–A)' },
                { value: 'next', label: tr('routinesPage.proximaAtividade') },
                { value: 'starts-desc', label: tr('routinesPage.maisRecentes') },
                { value: 'tasks-desc', label: tr('routinesPage.maisTarefas') }
              ]}
            />
          </div>
          {(search.trim() || statusFilter !== 'all' || sortBy !== 'name') && (
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setSearch('')
                setStatusFilter('all')
                setSortBy('name')
                setSelectedRoutineIds([])
              }}
            >
              {tr('ui.limpar')}
            </Button>
          )}
        </div>
      </div>
      {visibleRoutines.length > 0 && (
        <div className="routine-selection-toolbar">
          <Checkbox checked={allVisibleRoutinesSelected} onChange={toggleVisibleRoutineSelection}>
            {tr('routinesPage.selecionarTodasAsRotinas')}
          </Checkbox>
          {selectedRoutines.length > 0 && (
            <div className="routine-selection-actions">
              <span>
                {selectedRoutines.length}{' '}
                {selectedRoutines.length === 1
                  ? tr('routinesPage.rotinaSelecionada')
                  : tr('routinesPage.rotinasSelecionadas')}
              </span>
              <Button
                type="button"
                variant="destructive"
                onClick={() => setPendingDeleteRoutines(selectedRoutines)}
                disabled={busy}
              >
                <Trash2 size={14} /> {tr('routinesPage.excluirSelecionadas')}
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => setSelectedRoutineIds([])}
                disabled={busy}
              >
                {tr('routinesPage.limparSelecao')}
              </Button>
            </div>
          )}
        </div>
      )}
      {visibleRoutines.length === 0 ? (
        <div className="task-template-empty routine-empty">
          <CalendarClock size={24} aria-hidden="true" />
          <p>
            {search.trim() || statusFilter !== 'all'
              ? tr('routinesPage.nenhumaRotinaCorrespondeAosFiltros')
              : tr('routinesPage.crieUmaRotinaParaComecar')}
          </p>
          {!search.trim() && statusFilter === 'all' ? (
            <Button variant="outline" onClick={openNewRoutine}>
              <Plus size={15} /> {tr('routinesPage.criarRotina')}
            </Button>
          ) : (
            <Button
              variant="outline"
              onClick={() => {
                setSearch('')
                setStatusFilter('all')
                setSortBy('name')
              }}
            >
              {tr('taskFilters.limparFiltros')}
            </Button>
          )}
        </div>
      ) : (
        <div className="routine-list">
          {visibleRoutines.map((routine) => (
            <RoutineCard
              key={routine.id}
              routine={routine}
              workspace={workspaces.find((workspace) => workspace.id === routine.workspaceId)}
              humanDateOptions={humanDateOptions}
              busy={busy}
              selected={selectedRoutineIds.includes(routine.id)}
              onSelect={(checked) => toggleRoutineSelection(routine.id, checked)}
              onEdit={() => openRoutine(routine)}
              onCopy={() => void copyRoutine(routine)}
              onDelete={() => setPendingDeleteRoutines([routine])}
              onPause={(paused) => void setRoutinePause(routine, paused)}
            />
          ))}
        </div>
      )}
      {pendingDeleteRoutines && (
        <ConfirmationDialog
          title={
            pendingDeleteRoutines.length === 1
              ? tr('routinesPage.excluirRotina')
              : tr('routinesPage.excluirRotinasSelecionadas')
          }
          message={
            pendingDeleteRoutines.length === 1
              ? tr('routinesPage.excluirARotinaESeu', { name: pendingDeleteRoutines[0].name })
              : tr('routinesPage.excluirRotinasSelecionadasElasE', {
                  count: pendingDeleteRoutines.length
                })
          }
          confirmLabel={
            pendingDeleteRoutines.length === 1
              ? tr('routinesPage.excluirRotina2')
              : tr('routinesPage.excluirRotinas')
          }
          onCancel={() => setPendingDeleteRoutines(null)}
          onConfirm={() => {
            const targets = pendingDeleteRoutines
            setPendingDeleteRoutines(null)
            void deleteSelectedRoutines(targets)
          }}
        />
      )}
    </section>
  )
}

function RoutineCard({
  routine,
  workspace,
  humanDateOptions,
  busy,
  selected,
  onSelect,
  onEdit,
  onCopy,
  onDelete,
  onPause
}: {
  routine: TaskRoutine
  workspace?: WorkspaceSummary
  humanDateOptions: { enabled: boolean; range: number }
  busy: boolean
  selected: boolean
  onSelect: (selected: boolean) => void
  onEdit: () => void
  onCopy: () => void
  onDelete: () => void
  onPause: (paused: boolean) => void
}): React.JSX.Element {
  const nextActivity = getNextRoutineActivity(routine)
  const routineIcon = routineIconMap.get(routine.icon ?? 'CalendarDays') ?? CalendarDays

  return (
    <article className="routine-card">
      <header className="routine-card-header">
        <div className="routine-card-checkbox">
          <Checkbox checked={selected} onChange={onSelect}>
            <span className="sr-only">
              {selected ? tr('routinesPage.desmarcar') : tr('routinesPage.selecionar')}{' '}
              {tr('routinesPage.rotina', { name: routine.name })}
            </span>
          </Checkbox>
        </div>
        <div className="routine-card-heading">
          <span className="routine-card-icon" aria-hidden="true">
            {createElement(routineIcon, { size: 18 })}
          </span>
          <h2>{routine.name}</h2>
          <span className={`routine-status routine-status-${routine.status}`}>
            {routine.setupPending
              ? tr('routinesPage.configuracaoPendente')
              : routineStatusLabel(routine.status)}
          </span>
        </div>
        {routine.description && <p className="routine-context">{routine.description}</p>}
        {workspace && (
          <div
            className="routine-workspace-badge"
            title={
              workspace.description
                ? `${workspace.name} — ${workspace.description}`
                : workspace.name
            }
          >
            <WorkspaceIconGlyph icon={workspace.icon} size={13} />
            <span>
              Workspace: <strong>{displayName(workspace.name)}</strong>
            </span>
          </div>
        )}
        <div className="routine-validity">
          <CalendarClock size={14} />
          <span>{tr('routinesPage.vigencia')}</span>
          <strong>
            {formatDateTime(routine.startsAt, humanDateOptions)}
            {routine.endsAt
              ? tr('routinesPage.ate', { v: formatDateTime(routine.endsAt, humanDateOptions) })
              : tr('routinesPage.semTermino')}
          </strong>
        </div>
        {nextActivity && (
          <div className="routine-next-activity">
            <Clock3 size={14} aria-hidden="true" />
            <span>{tr('routinesPage.proximaAtividade2')}</span>
            <strong>{nextActivity.title}</strong>
            <span className="routine-next-activity-time">{formatTimeUntil(nextActivity.at)}</span>
          </div>
        )}
        <div className="routine-actions">
          <Button type="button" variant="outline" onClick={onEdit} disabled={busy}>
            {tr('routinesPage.editarRotina')}
          </Button>
          <Button
            type="button"
            variant="ghost"
            iconOnly
            aria-label={tr('routinesPage.copiarRotina', { name: routine.name })}
            onClick={onCopy}
            disabled={busy}
          >
            <Copy size={14} />
          </Button>
          {routine.status === 'paused' ? (
            <Button
              type="button"
              variant="ghost"
              iconOnly
              aria-label={tr('routinesPage.retomarRotina', { name: routine.name })}
              onClick={() => onPause(false)}
              disabled={busy}
            >
              <Play size={14} />
            </Button>
          ) : (
            routine.status !== 'ended' && (
              <Button
                type="button"
                variant="ghost"
                iconOnly
                aria-label={tr('routinesPage.pausarRotina', { name: routine.name })}
                onClick={() => onPause(true)}
                disabled={busy}
              >
                <Pause size={14} />
              </Button>
            )
          )}
          <Button
            type="button"
            variant="ghost"
            iconOnly
            aria-label={tr('routinesPage.excluirRotina3', { name: routine.name })}
            onClick={onDelete}
            disabled={busy}
          >
            <Trash2 size={15} />
          </Button>
        </div>
      </header>
      {routine.items.length > 0 && (
        <div className="routine-summary-items">
          {routine.items.map((item) => (
            <div className="routine-summary-item" key={item.id}>
              <strong>{item.content.title}</strong>
              <span className="routine-summary-frequency">
                <small>
                  {item.frequency === 'once'
                    ? tr('routinesPage.frequencia')
                    : tr('autoBackupSettings.intervalo')}
                </small>
                <span>{frequencyLabel(item)}</span>
              </span>
              <span className="routine-next-run">
                <Clock3 size={12} />
                <span className="routine-summary-detail">
                  <small>{tr('routinesPage.proximaAtivacao')}</small>
                  <span>
                    {routine.status === 'paused'
                      ? tr('routinesPage.rotinaPausada')
                      : item.status === 'ended'
                        ? tr('routinesPage.encerrado')
                        : item.status === 'paused'
                          ? tr('routinesPage.pausada')
                          : item.nextRunAt
                            ? formatDateTime(item.nextRunAt, humanDateOptions)
                            : tr('routinesPage.calculandoProximoHorario')}
                  </span>
                </span>
              </span>
              <span className={`routine-item-status routine-item-status-${item.status}`}>
                {itemStatusLabel(item.status)}
              </span>
            </div>
          ))}
        </div>
      )}
    </article>
  )
}

function RoutineItemEditor({
  item,
  templates,
  tags,
  onClose,
  onSave
}: {
  item: RoutineItem | null
  templates: TaskTemplate[]
  tags: Tag[]
  onClose: () => void
  onSave: (item: RoutineItem) => Promise<void>
}): React.JSX.Element {
  const [templateId, setTemplateId] = useState('')
  const priorityLabel = usePriorityLabel()
  const priorityOptions = [
    { value: '', label: priorityLabel(null) },
    ...PRIORITIES.map((value) => ({ value, label: priorityLabel(value) }))
  ]
  const [content, setContent] = useState<TaskTemplateContent>(() =>
    item ? item.content : emptyContent()
  )
  const [estimate, setEstimate] = useState(() =>
    formatEstimate(item?.content.estimatedSeconds ?? null)
  )
  const [frequency, setFrequency] = useState<RoutineItem['frequency']>(
    item?.frequency ?? 'recurring'
  )
  const [interval, setInterval] = useState(item?.interval ?? 1)
  const [unit, setUnit] = useState<RoutineFrequencyUnit>(item?.unit ?? 'days')
  const [weekdays, setWeekdays] = useState<number[]>(item?.weekdays ?? [])
  const [dailyTime, setDailyTime] = useState(item?.dailyTime ?? DEFAULT_SCHEDULE_TIME)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const [boardOpen, setBoardOpen] = useState(false)

  function updateContent(change: Partial<TaskTemplateContent>): void {
    setContent((current) => ({ ...current, ...change }))
  }

  function useTemplate(id: string): void {
    setTemplateId(id)
    const template = templates.find((candidate) => candidate.id === id)
    if (template) {
      const next = copyTemplate(template)
      setContent(next)
      setEstimate(formatEstimate(next.estimatedSeconds))
    }
  }

  function toggleWeekday(day: number, checked: boolean): void {
    setWeekdays((current) =>
      checked
        ? [...new Set([...current, day])].sort((a, b) => a - b)
        : current.filter((value) => value !== day)
    )
  }

  async function submit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (!content.title.trim()) {
      setError(tr('routinesPage.informeOTituloDaTarefa'))
      return
    }
    if (frequency === 'recurring' && unit === 'weekdays' && weekdays.length === 0) {
      setError(tr('routinesPage.selecioneAoMenosUmDia'))
      return
    }
    setBusy(true)
    setError('')
    try {
      const nextContent = { ...content, estimatedSeconds: parseDuration(estimate) }
      const now = new Date().toISOString()
      await onSave({
        id: item?.id ?? crypto.randomUUID(),
        content: nextContent,
        frequency,
        interval: frequency === 'once' ? 1 : interval,
        unit,
        weekdays,
        dailyTime,
        status: item?.status ?? 'active',
        nextRunAt: item?.nextRunAt ?? null,
        addedAt: item?.addedAt ?? now
      })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : tr('taskBlock.naoFoiPossivelSalvarA'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="page-section routine-page routine-subpage routine-item-editor-page">
      <header className="routine-subpage-heading">
        <Button data-sound="back" variant="ghost" onClick={onClose}>
          <ArrowLeft size={16} /> {tr('routinesPage.voltarAsTarefas')}
        </Button>
        <div className="routine-subpage-heading-copy">
          <p className="eyebrow">{tr('routinesPage.tarefaConteudoEFrequencia')}</p>
          <h1>
            {item
              ? tr('routinesPage.editarTarefaDaRotina')
              : tr('routinesPage.configurarNovaTarefa')}
          </h1>
          <p className="setting-description">
            {tr('routinesPage.osHorariosRelativosSaoCalculados')}
          </p>
        </div>
        <Button
          type="button"
          variant="ghost"
          iconOnly
          className={content.board ? 'routine-board-action has-board' : 'routine-board-action'}
          aria-label={
            content.board
              ? tr('taskTemplatesDialog.editarMural')
              : tr('taskTemplatesDialog.montarMural')
          }
          title={tr('routinesPage.muralDasProximasTarefas')}
          onClick={() => setBoardOpen(true)}
        >
          <Network size={17} />
        </Button>
      </header>
      <form className="routine-item-editor" onSubmit={(event) => void submit(event)}>
        <section className="routine-form-section">
          <h2>{tr('routinesPage.conteudoDaTarefa')}</h2>
          <div className="form-field">
            <span>{tr('routinesPage.usarUmModeloComoPonto')}</span>
            <SelectPicker
              label={tr('routinesPage.modeloParaPreencherATarefa')}
              value={templateId}
              onChange={useTemplate}
              options={[
                { value: '', label: tr('routinesPage.criarDoZero') },
                ...templates.map((template) => ({ value: template.id, label: template.name }))
              ]}
            />
          </div>
          <label className="form-field">
            <span>{tr('taskDetailsDialog.titulo')}</span>
            <Input
              required
              maxLength={MAX_TASK_TITLE_LENGTH}
              value={content.title}
              onChange={(event) => updateContent({ title: event.target.value })}
            />
          </label>
          <div className="form-field">
            <span>{tr('boardCard.descricao')}</span>
            <MarkdownDescription
              value={content.description}
              onChange={(description) => updateContent({ description })}
            />
          </div>
          <div className="routine-item-content-grid">
            <div className="form-field">
              <span>{tr('taskDetailsDialog.prioridade')}</span>
              <SelectPicker
                label={tr('taskDetailsDialog.prioridade')}
                value={content.priority ?? ''}
                options={priorityOptions}
                onChange={(value) =>
                  updateContent({ priority: (value || null) as TaskPriority | null })
                }
              />
            </div>
            <label className="form-field">
              <span>{tr('taskDetailsDialog.estimativa')}</span>
              <Input
                placeholder="Ex.: 1h 20m"
                value={estimate}
                onChange={(event) => setEstimate(event.target.value)}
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
        </section>
        <section className="routine-form-section">
          <div className="routine-editor-section-heading">
            <div>
              <h2>{tr('kanbanBoard.subtarefas')}</h2>
              <p>{tr('routinesPage.asSubtarefasComecamIncompletasQuando')}</p>
            </div>
            <Button
              type="button"
              variant="outline"
              onClick={() => updateContent({ subtasks: [...content.subtasks, { title: '' }] })}
            >
              <Plus size={14} /> {tr('routinesPage.adicionarSubtarefa')}
            </Button>
          </div>
          {content.subtasks.map((subtask, index) => (
            <div className="routine-subtask-row" key={index}>
              <Input
                aria-label={tr('taskTemplatesDialog.tituloDaSubtarefa', { v: index + 1 })}
                value={subtask.title}
                onChange={(event) =>
                  updateContent({
                    subtasks: content.subtasks.map((entry, entryIndex) =>
                      entryIndex === index ? { title: event.target.value } : entry
                    )
                  })
                }
                placeholder={tr('routinesPage.tituloDaSubtarefa')}
              />
              <Button
                type="button"
                variant="ghost"
                iconOnly
                aria-label={tr('taskTemplatesDialog.removerSubtarefa', { v: index + 1 })}
                onClick={() =>
                  updateContent({
                    subtasks: content.subtasks.filter((_, entryIndex) => entryIndex !== index)
                  })
                }
              >
                <Trash2 size={14} />
              </Button>
            </div>
          ))}
        </section>
        <section className="routine-form-section routine-frequency-section">
          <div className="routine-section-heading">
            <div>
              <h2>{tr('routinesPage.frequenciaDaTarefa')}</h2>
              <p>{tr('routinesPage.definaQuandoEstaTarefaSera')}</p>
            </div>
          </div>
          <div className="routine-frequency-panel">
            <div
              className={`routine-frequency-grid routine-frequency-grid-${
                frequency === 'once' ? 'one' : unit === 'weekdays' ? 'two' : 'three'
              }`}
            >
              <div className="form-field">
                <span>{tr('routinesPage.repeticao')}</span>
                <SelectPicker
                  label={tr('routinesPage.repeticaoDaTarefa')}
                  value={frequency}
                  onChange={(value) => setFrequency(value as RoutineItem['frequency'])}
                  options={[
                    { value: 'once', label: tr('routinesPage.umaVez') },
                    { value: 'recurring', label: tr('routinesPage.recorrente') }
                  ]}
                />
              </div>
              {frequency === 'recurring' && unit !== 'weekdays' && (
                <label className="form-field">
                  <span>{tr('routinesPage.aCada2')}</span>
                  <NumberInput
                    value={interval}
                    min={1}
                    max={10000}
                    label={tr('autoBackupSettings.intervalo')}
                    onChange={setInterval}
                  />
                </label>
              )}
              {frequency === 'recurring' && (
                <div className="form-field">
                  <span>{tr('routinesPage.unidade')}</span>
                  <SelectPicker
                    label={tr('routinesPage.unidadeDaFrequencia')}
                    value={unit}
                    onChange={(value) => setUnit(value as RoutineFrequencyUnit)}
                    options={unitOptions}
                  />
                </div>
              )}
            </div>
            {frequency === 'recurring' && (unit === 'days' || unit === 'weekdays') && (
              <div className="routine-frequency-time">
                <label className="form-field">
                  <span>{tr('routinesPage.horarioExatoDaOcorrencia')}</span>
                  <TimePicker
                    value={dailyTime}
                    label={tr('routinesPage.horarioExatoDaOcorrencia')}
                    onChange={setDailyTime}
                  />
                </label>
              </div>
            )}
            {frequency === 'recurring' && unit === 'weekdays' && (
              <fieldset className="routine-weekday-picker">
                <legend>{tr('routinesPage.diasDaSemana')}</legend>
                <p>{tr('routinesPage.selecioneUmOuMaisDias')}</p>
                <div>
                  {weekDays.map((day) => (
                    <Checkbox
                      key={day.value}
                      checked={weekdays.includes(day.value)}
                      onChange={(checked) => toggleWeekday(day.value, checked)}
                    >
                      {day.label}
                    </Checkbox>
                  ))}
                </div>
              </fieldset>
            )}
            <div className="routine-frequency-preview" role="status">
              <Clock3 size={14} aria-hidden="true" />
              <span>
                {frequency === 'once'
                  ? tr('routinesPage.estaTarefaSeraCriadaUma')
                  : unit === 'weekdays'
                    ? tr('routinesPage.seraCriada', {
                        v:
                          weekdays.length > 0
                            ? tr('routinesPage.nosDiasSelecionadosAs', { dailyTime })
                            : tr('routinesPage.quandoOsDiasForemSelecionados')
                      })
                    : unit === 'days'
                      ? tr('routinesPage.seraCriadaACadaAs', {
                          interval,
                          v:
                            interval === 1
                              ? tr('taskTemplatesDialog.dia')
                              : tr('taskTemplatesDialog.dias'),
                          dailyTime
                        })
                      : tr('routinesPage.seraCriadaACada', {
                          interval,
                          v:
                            unit === 'hours'
                              ? interval === 1
                                ? tr('ui.hora3')
                                : tr('taskReminderSettings.horas')
                              : interval === 1
                                ? tr('taskReminderSettings.minuto')
                                : tr('ui.minutos')
                        })}
              </span>
            </div>
          </div>
        </section>
        <section className="routine-form-section routine-dates-section">
          <div className="routine-section-heading">
            <div>
              <h2>{tr('routinesPage.datasDaTarefa')}</h2>
              <p>{tr('routinesPage.opcionalSeATarefaVeio')}</p>
            </div>
          </div>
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
        </section>
        {error && (
          <p className="setting-feedback error" role="alert">
            {error}
          </p>
        )}
        <footer className="routine-page-footer">
          <Button data-sound="back" type="button" variant="ghost" onClick={onClose} disabled={busy}>
            {COMMON_TEXT.cancel}
          </Button>
          <Button type="submit" disabled={busy}>
            {busy
              ? COMMON_TEXT.saving
              : item
                ? COMMON_TEXT.saveChanges
                : tr('routinesPage.adicionarTarefaARotina')}
          </Button>
        </footer>
      </form>
      {boardOpen && (
        <TaskBoard
          draft={{
            title: content.title || tr('routinesPage.novaTarefa'),
            content: content.board ?? null,
            onChange: (board) => setContent((current) => withBoard(current, board))
          }}
          onClose={() => setBoardOpen(false)}
        />
      )}
    </section>
  )
}

function RoutineDetailsForm({
  routineName,
  setRoutineName,
  routineDescription,
  setRoutineDescription,
  routineIcon,
  setRoutineIcon,
  workspaces,
  routineWorkspaceId,
  setRoutineWorkspaceId,
  startsAt,
  setStartsAt,
  endsAt,
  setEndsAt,
  runImmediately,
  setRunImmediately,
  routineTarget,
  error,
  busy,
  saveRoutineDetails,
  onCancel
}: {
  routineName: string
  setRoutineName: (value: string) => void
  routineDescription: string
  setRoutineDescription: (value: string) => void
  routineIcon: string
  setRoutineIcon: (value: string) => void
  workspaces: WorkspaceSummary[]
  routineWorkspaceId: string
  setRoutineWorkspaceId: (value: string) => void
  startsAt: string
  setStartsAt: (value: string) => void
  endsAt: string
  setEndsAt: (value: string) => void
  runImmediately: boolean
  setRunImmediately: (value: boolean) => void
  routineTarget: TaskRoutine | null
  error: string
  busy: boolean
  saveRoutineDetails: (event: React.FormEvent<HTMLFormElement>) => Promise<void>
  onCancel: () => void
}): React.JSX.Element {
  return (
    <form className="routine-details-form" onSubmit={(event) => void saveRoutineDetails(event)}>
      <section className="routine-form-section">
        <div className="routine-section-heading">
          <div>
            <h2>{tr('routinesPage.identificacao')}</h2>
            <p>{tr('routinesPage.deUmNomeClaroE')}</p>
          </div>
        </div>
        <div className="routine-identification-grid">
          <div className="routine-identification-main">
            <label className="form-field">
              <span>{tr('routinesPage.nomeDaRotina')}</span>
              <Input
                required
                maxLength={MAX_ROUTINE_NAME_LENGTH}
                value={routineName}
                onChange={(event) => setRoutineName(event.target.value)}
                placeholder={tr('routinesPage.exReunioes')}
              />
            </label>
            <label className="form-field">
              <span>
                {tr('routinesPage.descricaoOuContexto')}{' '}
                <small>{tr('workspaceDialog.opcional')}</small>
              </span>
              <Textarea
                rows={4}
                maxLength={MAX_ROUTINE_DESCRIPTION_LENGTH}
                value={routineDescription}
                onChange={(event) => setRoutineDescription(event.target.value)}
                placeholder={tr('routinesPage.expliqueOObjetivoDesteGrupo')}
              />
            </label>
            <div className="form-field">
              <span>
                {tr('routinesPage.workspaceDasTarefas')}{' '}
                <small>{tr('routinesPage.obrigatorio')}</small>
              </span>
              <SelectPicker
                label={tr('routinesPage.workspaceDasTarefas')}
                value={routineWorkspaceId}
                options={workspaces.map((workspace) => ({
                  value: workspace.id,
                  label: displayName(workspace.name)
                }))}
                onChange={setRoutineWorkspaceId}
              />
              <small className="routine-workspace-hint">
                {tr('routinesPage.asTarefasCriadasPorEsta')}
              </small>
            </div>
          </div>
          <IconPicker
            label={tr('routinesPage.iconeDaRotina')}
            value={routineIcon}
            options={routineIconOptions}
            onChange={setRoutineIcon}
          />
        </div>
      </section>
      <section className="routine-form-section">
        <h2>{tr('routinesPage.vigencia2')}</h2>
        <p>{tr('routinesPage.escolhaQuandoARotinaComeca')}</p>
        <div className="routine-date-grid">
          <div className="form-field">
            <span>
              {tr('taskDetailsDialog.dataEHoraDeInicio')}{' '}
              <small>{tr('routinesPage.obrigatorio')}</small>
            </span>
            <DateTimePicker
              label={tr('routinesPage.dataEHoraDeInicio')}
              value={startsAt}
              onChange={setStartsAt}
            />
          </div>
          <div className="form-field">
            <span>
              {tr('routinesPage.dataEHoraDeTermino')}{' '}
              <small>{tr('workspaceDialog.opcional')}</small>
            </span>
            <DateTimePicker
              label={tr('routinesPage.dataEHoraDeTermino2')}
              value={endsAt}
              onChange={setEndsAt}
            />
          </div>
        </div>
      </section>
      {!routineTarget && (
        <section className="routine-form-section routine-first-run-section">
          <h2>{tr('routinesPage.primeiraExecucao')}</h2>
          <Checkbox checked={runImmediately} onChange={setRunImmediately}>
            {tr('routinesPage.criarAsTarefasQuandoA')}
          </Checkbox>
          <p>{tr('routinesPage.seDesativadaCadaTarefaSera')}</p>
        </section>
      )}
      {error && (
        <p className="setting-feedback error" role="alert">
          {error}
        </p>
      )}
      <footer className="routine-page-footer">
        <Button data-sound="back" type="button" variant="ghost" onClick={onCancel}>
          {COMMON_TEXT.cancel}
        </Button>
        <Button type="submit" disabled={busy}>
          {busy ? COMMON_TEXT.saving : tr('routinesPage.continuarParaConfigurarTarefas')}
        </Button>
      </footer>
    </form>
  )
}
