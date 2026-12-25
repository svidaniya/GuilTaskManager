import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, Check, Network, Repeat } from 'lucide-react'
import type { BoardItem } from '../../../../shared/board'
import type { Task, TaskStatusDefinition } from '../../../../shared/task'
import { GENERAL_WORKSPACE_ID } from '../../../../shared/workspace'
import { data } from '../../api/data'
import { SelectPicker } from '../../components/ui'
import { usePriorityLabel } from '../settings/preferencesContext'
import { useWorkspaces } from '../workspaces/workspaceContext'
import { invalidateCachedWorkspace } from '../workspaces/workspaceDataCache'
import { WorkspaceIconGlyph } from '../workspaces/workspaceIcons'
import type { CardPatch } from './BoardCard'
import { TASKS_CHANGED_EVENT } from './boardEvents'
import { language, displayName, tr } from '../../../../shared/i18n'

/** Tarefas e subtarefas numa lista só. */
function flatten(tasks: Task[]): Task[] {
  return tasks.flatMap((task) => [task, ...flatten(task.subtasks)])
}

const normalize = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

/** Altura do bloco como linha e como lista de escolha. */
const ROW_HEIGHT = 100
const PICKER_HEIGHT = 320

/** Uma tarefa de qualquer workspace, como uma linha no mural. Nada dela é editado aqui. */
export function TaskBlock({
  item,
  onChange,
  onOpenBoard,
  onGoToTask
}: {
  item: BoardItem
  onChange: (patch: CardPatch) => void
  onOpenBoard: (task: Task) => void
  onGoToTask: (task: Task) => void
}): React.JSX.Element {
  const [tasks, setTasks] = useState<Task[] | null>(null)
  const [statuses, setStatuses] = useState<TaskStatusDefinition[]>([])
  const [search, setSearch] = useState('')
  const [picking, setPicking] = useState(false)
  const [error, setError] = useState('')
  const pickerRef = useRef<HTMLDivElement>(null)
  const { workspaces } = useWorkspaces()
  const priorityLabel = usePriorityLabel()
  const [now] = useState(Date.now)

  useEffect(() => {
    const load = (): void => {
      void Promise.all([data.tasks.listView(GENERAL_WORKSPACE_ID), data.statuses.list()]).then(
        ([list, available]) => {
          setStatuses(available)
          setTasks(flatten(list))
        },
        () => setError(tr('taskBlock.naoFoiPossivelCarregarAs'))
      )
    }
    load()
    window.addEventListener(TASKS_CHANGED_EVENT, load)
    return () => window.removeEventListener(TASKS_CHANGED_EVENT, load)
  }, [])

  const target = tasks?.find((task) => task.id === item.ref)
  const listing = tasks !== null && (!target || picking)
  const height = listing ? PICKER_HEIGHT : ROW_HEIGHT

  // Trocando de tarefa, um clique fora desiste e mantém a anterior.
  const replacing = picking && target !== undefined
  useEffect(() => {
    if (!replacing) return
    const dismiss = (event: PointerEvent): void => {
      if (pickerRef.current?.contains(event.target as Node)) return
      setPicking(false)
      setSearch('')
    }
    document.addEventListener('pointerdown', dismiss, true)
    return () => document.removeEventListener('pointerdown', dismiss, true)
  }, [replacing])

  // O bloco se ajusta ao que mostra, para não sobrar espaço vazio.
  useEffect(() => {
    if (tasks !== null && item.height !== height) onChange({ height })
  }, [tasks, height, item.height, onChange])

  if (!tasks) return <p className="board-task-empty">{error || tr('taskBlock.carregando')}</p>

  const workspaceOf = (task: Task): (typeof workspaces)[number] | undefined =>
    workspaces.find((workspace) => workspace.id === task.workspaceId)

  if (!target || picking) {
    const term = normalize(search.trim())
    const found = tasks
      .filter((task) => !term || normalize(task.title).includes(term))
      .sort((a, b) => Number(a.completedAt !== null) - Number(b.completedAt !== null))
    return (
      <div className="board-task-picker" ref={pickerRef}>
        <input
          type="search"
          className="board-task-search"
          aria-label={tr('taskBlock.buscarTarefa')}
          placeholder={tr('taskBlock.buscarEmTodosOsWorkspaces')}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <div className="board-task-list board-scroll">
          {found.map((task) => {
            const workspace = workspaceOf(task)
            return (
              <button
                key={task.id}
                type="button"
                className="board-task-option"
                onClick={() => {
                  onChange({ ref: task.id })
                  setPicking(false)
                  setSearch('')
                }}
              >
                {workspace ? <WorkspaceIconGlyph icon={workspace.icon} /> : <span />}
                <span>{task.title}</span>
                <small>
                  {workspace && displayName(workspace.name)} · {displayName(task.status)}
                </small>
              </button>
            )
          })}
          {!found.length && (
            <p className="board-task-empty">{tr('taskBlock.nenhumaTarefaEncontrada')}</p>
          )}
        </div>
      </div>
    )
  }

  async function run(action: () => Promise<Task>): Promise<void> {
    setError('')
    try {
      const saved = await action()
      invalidateCachedWorkspace(saved.workspaceId)
      invalidateCachedWorkspace(GENERAL_WORKSPACE_ID)
      window.dispatchEvent(new Event(TASKS_CHANGED_EVENT))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : tr('taskBlock.naoFoiPossivelSalvarA'))
    }
  }

  const done = target!.completedAt !== null
  const task = target!
  const workspace = workspaceOf(task)
  const overdue = !done && task.dueAt !== null && Date.parse(task.dueAt) < now

  return (
    <div className={`board-task${done ? ' done' : ''}`}>
      <button
        type="button"
        className="board-task-check"
        aria-label={done ? tr('taskBlock.reabrirTarefa') : tr('taskBlock.concluirTarefa')}
        title={done ? tr('taskBlock.reabrirTarefa') : tr('taskBlock.concluirTarefa')}
        onClick={() =>
          void run(() => (done ? data.tasks.reopen(task.id) : data.tasks.complete(task.id)))
        }
      >
        <Check size={13} strokeWidth={3} />
      </button>
      <div className="board-task-main">
        <strong title={task.description || task.title}>{task.title}</strong>
        <div className="board-task-meta">
          <SelectPicker
            label={tr('taskBlock.statusDaTarefa')}
            value={task.status}
            options={statuses.map((status) => ({
              value: status.name,
              label: displayName(status.name)
            }))}
            onChange={(status) => void run(() => data.tasks.setStatus(task.id, status))}
          />
          {workspace && (
            <span>
              <WorkspaceIconGlyph icon={workspace.icon} size={11} />
              {displayName(workspace.name)}
            </span>
          )}
          {task.priority && <span>{priorityLabel(task.priority)}</span>}
          {task.dueAt && (
            <span className={overdue ? 'overdue' : undefined}>
              {new Date(task.dueAt).toLocaleDateString(language(), {
                day: '2-digit',
                month: 'short'
              })}
            </span>
          )}
          {task.subtaskProgress.total > 0 && (
            <span>
              {task.subtaskProgress.completed}/{task.subtaskProgress.total}
            </span>
          )}
        </div>
        {error && (
          <p className="board-task-error" role="alert">
            {error}
          </p>
        )}
      </div>
      <div className="board-task-actions">
        <button
          type="button"
          aria-label={tr('taskBlock.irParaATarefa')}
          title={tr('taskBlock.irParaATarefa')}
          onClick={() => onGoToTask(task)}
        >
          <ArrowUpRight size={15} />
        </button>
        <button
          type="button"
          aria-label={tr('taskBlock.abrirOMuralDela')}
          title={tr('taskBlock.abrirOMuralDela')}
          onClick={() => onOpenBoard(task)}
        >
          <Network size={14} />
        </button>
        <button
          type="button"
          aria-label={tr('taskBlock.trocarTarefa')}
          title={tr('taskBlock.trocarTarefa')}
          onClick={() => setPicking(true)}
        >
          <Repeat size={13} />
        </button>
      </div>
    </div>
  )
}
