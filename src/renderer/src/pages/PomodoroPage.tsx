import { data as apiData } from '../api/data'
import { useCallback, useEffect, useRef, useState } from 'react'
import { LockKeyhole, Pause, Play, RotateCcw, SkipForward } from 'lucide-react'
import {
  clearGeneralPomodoroCycles,
  completePomodoroPhase,
  createDefaultPomodoroStore,
  createPomodoroStoreFromState,
  DEFAULT_POMODORO_STATE,
  getCompletedPomodoroCycles,
  getNextPomodoroBreakPhase,
  getPomodoroDurationSeconds,
  getPomodoroRemainingSeconds,
  getPomodoroStoreState,
  getRunningPomodoroWorkspaceId,
  POMODORO_STORAGE_KEY,
  POMODORO_WORKSPACES_STORAGE_KEY,
  removePomodoroWorkspaceState,
  setPomodoroStoreState,
  skipPomodoroBreak,
  validatePomodoroState,
  validatePomodoroStore,
  type PomodoroPhase,
  type PomodoroState,
  type PomodoroStore
} from '../../../shared/pomodoro'
import { Button, ContentSection, NumberInput, SelectPicker } from '../components/ui'
import { notify } from '../services/notifications'
import { useWorkspaces } from '../features/workspaces/workspaceContext'
import { PROFILE_DATA_CHANGED_EVENT } from '../features/workspaces/profileDataEvent'
import {
  getCachedWorkspaceData,
  setCachedTracker,
  subscribeWorkspaceData
} from '../features/workspaces/workspaceDataCache'
import type { Task, TaskStatusDefinition } from '../../../shared/task'

function containsTask(tasks: readonly Task[], taskId: string): boolean {
  return tasks.some((task) => task.id === taskId || containsTask(task.subtasks, taskId))
}

function collectTaskLabels(
  tasks: readonly Task[],
  labels: Record<string, string> = {}
): Record<string, string> {
  for (const task of tasks) {
    labels[task.id] = task.title
    collectTaskLabels(task.subtasks, labels)
  }
  return labels
}

const phaseOptions: { id: PomodoroPhase; label: string; shortLabel: string }[] = [
  { id: 'focus', label: 'Foco', shortLabel: 'Sessão de foco' },
  { id: 'shortBreak', label: 'Pausa curta', shortLabel: 'Pausa curta' },
  { id: 'longBreak', label: 'Pausa longa', shortLabel: 'Pausa longa' }
]

// O cache do Geral agrega todos os workspaces; o Pomodoro continua separado por workspace.
function getOwnCachedData(workspaceId: string): ReturnType<typeof getCachedWorkspaceData> {
  const cached = getCachedWorkspaceData(workspaceId)
  return (
    cached && {
      ...cached,
      tasks: cached.tasks.filter((task) => task.workspaceId === workspaceId)
    }
  )
}

export function PomodoroPage({
  active,
  onNotify
}: {
  active: boolean
  onNotify: (message: string) => void
}): React.JSX.Element | null {
  const {
    activeWorkspaceId: workspaceId,
    workspaces,
    setRunningPomodoroWorkspaceId
  } = useWorkspaces()
  const [store, setStore] = useState<PomodoroStore>(() => createDefaultPomodoroStore())
  const storeRef = useRef(store)
  const [runningWorkspaceId, setRunningWorkspaceId] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [loadingError, setLoadingError] = useState('')
  const [error, setError] = useState('')
  const [now, setNow] = useState(0)
  const [saving, setSaving] = useState(false)
  const [completionMessage, setCompletionMessage] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [initialTaskSnapshot] = useState(() => {
    const cached = getOwnCachedData(workspaceId)
    if (!cached) return null
    const terminalStatuses = new Set(
      cached.statuses
        .filter((status) => status.isCompleted || status.isCancelled)
        .map(({ name }) => name)
    )
    return {
      workspaceId,
      options: cached.tasks
        .filter((task) => !terminalStatuses.has(task.status))
        .map((task) => ({ value: task.id, label: task.title })),
      labels: collectTaskLabels(cached.tasks)
    }
  })
  const [taskOptions, setTaskOptions] = useState<{ value: string; label: string }[]>(
    () => initialTaskSnapshot?.options ?? []
  )
  const [taskLabels, setTaskLabels] = useState<Record<string, string>>(
    () => initialTaskSnapshot?.labels ?? {}
  )
  const [taskDataWorkspaceId, setTaskDataWorkspaceId] = useState<string | null>(
    () => initialTaskSnapshot?.workspaceId ?? null
  )
  const [taskLoadError, setTaskLoadError] = useState('')
  const [taskAttempt, setTaskAttempt] = useState(0)
  const workspaceIdRef = useRef(workspaceId)
  const finishing = useRef(false)
  const operationBusy = useRef(false)
  const workspaceTaskOptions = taskDataWorkspaceId === workspaceId ? taskOptions : []
  const workspaceTaskLabels = taskDataWorkspaceId === workspaceId ? taskLabels : {}
  const state = getPomodoroStoreState(store, workspaceId)
  const lockedByOther = loaded && runningWorkspaceId !== null && runningWorkspaceId !== workspaceId
  const runningWorkspaceName =
    runningWorkspaceId === null
      ? null
      : (workspaces.find((workspace) => workspace.id === runningWorkspaceId)?.name ??
        'outro workspace')

  const persistStore = useCallback(
    async (nextStore: PomodoroStore): Promise<void> => {
      await apiData.storage.set(POMODORO_WORKSPACES_STORAGE_KEY, nextStore)
      storeRef.current = nextStore
      setStore(nextStore)
      const runningId = getRunningPomodoroWorkspaceId(nextStore)
      setRunningWorkspaceId(runningId)
      setRunningPomodoroWorkspaceId(runningId)
    },
    [setRunningPomodoroWorkspaceId]
  )

  const saveWorkspaceState = useCallback(
    async (targetWorkspaceId: string, nextState: PomodoroState): Promise<void> => {
      const nextStore = setPomodoroStoreState(
        storeRef.current,
        targetWorkspaceId,
        clearGeneralPomodoroCycles(nextState)
      )
      await persistStore(nextStore)
      setNow(Date.now())
    },
    [persistStore]
  )

  const applyWorkspaceTaskData = useCallback(
    (tasks: Task[], statuses: TaskStatusDefinition[], targetWorkspaceId: string): void => {
      const terminalStatuses = new Set(
        statuses
          .filter((status) => status.isCompleted || status.isCancelled)
          .map(({ name }) => name)
      )
      setTaskOptions(
        tasks
          .filter((task) => !terminalStatuses.has(task.status))
          .map((task) => ({ value: task.id, label: task.title }))
      )
      setTaskLabels(collectTaskLabels(tasks))
      setTaskDataWorkspaceId(targetWorkspaceId)
      setTaskLoadError('')
      const current = getPomodoroStoreState(storeRef.current, targetWorkspaceId)
      if (current.taskId !== null && !containsTask(tasks, current.taskId)) {
        try {
          const nextStore = setPomodoroStoreState(
            storeRef.current,
            targetWorkspaceId,
            clearGeneralPomodoroCycles({ ...current, taskId: null })
          )
          void persistStore(nextStore).catch((cause: unknown) =>
            setError(
              cause instanceof Error
                ? cause.message
                : 'Não foi possível salvar a alteração do Pomodoro.'
            )
          )
        } catch (cause) {
          setError(
            cause instanceof Error
              ? cause.message
              : 'Não foi possível salvar a alteração do Pomodoro.'
          )
        }
      }
    },
    [persistStore]
  )

  useEffect(() => {
    workspaceIdRef.current = workspaceId
  }, [workspaceId])

  useEffect(() => {
    const handleProfileDataChanged = (): void => setAttempt((value) => value + 1)
    window.addEventListener(PROFILE_DATA_CHANGED_EVENT, handleProfileDataChanged)
    return () => window.removeEventListener(PROFILE_DATA_CHANGED_EVENT, handleProfileDataChanged)
  }, [])

  useEffect(() => {
    let cancelled = false
    Promise.all([
      apiData.storage.get(POMODORO_WORKSPACES_STORAGE_KEY),
      apiData.storage.get(POMODORO_STORAGE_KEY)
    ])
      .then(([storedStore, legacyState]) => {
        let nextStore: PomodoroStore
        let needsPersist = false
        let migratedFromLegacy = false
        if (storedStore !== null) {
          nextStore = validatePomodoroStore(storedStore)
        } else {
          const legacy =
            legacyState === null
              ? DEFAULT_POMODORO_STATE
              : clearGeneralPomodoroCycles(validatePomodoroState(legacyState))
          nextStore = createPomodoroStoreFromState(workspaceIdRef.current, legacy)
          needsPersist = true
          migratedFromLegacy = legacyState !== null
        }
        const cached = getOwnCachedData(workspaceIdRef.current)
        const current = getPomodoroStoreState(nextStore, workspaceIdRef.current)
        if (cached && current.taskId !== null && !containsTask(cached.tasks, current.taskId)) {
          nextStore = setPomodoroStoreState(
            nextStore,
            workspaceIdRef.current,
            clearGeneralPomodoroCycles({ ...current, taskId: null })
          )
          needsPersist = true
        }
        if (cancelled) return
        storeRef.current = nextStore
        setStore(nextStore)
        const runningId = getRunningPomodoroWorkspaceId(nextStore)
        setRunningWorkspaceId(runningId)
        setRunningPomodoroWorkspaceId(runningId)
        setLoaded(true)
        setLoadingError('')
        setNow(Date.now())
        if (needsPersist)
          void apiData.storage
            .set(POMODORO_WORKSPACES_STORAGE_KEY, nextStore)
            .then(() =>
              migratedFromLegacy ? apiData.storage.remove(POMODORO_STORAGE_KEY) : undefined
            )
            .catch((cause: unknown) =>
              setError(
                cause instanceof Error ? cause.message : 'Não foi possível salvar o Pomodoro.'
              )
            )
      })
      .catch((cause: unknown) => {
        if (!cancelled) {
          setRunningPomodoroWorkspaceId(null)
          setLoadingError(
            cause instanceof Error ? cause.message : 'Não foi possível carregar o Pomodoro.'
          )
        }
      })
    return () => {
      cancelled = true
    }
  }, [attempt, setRunningPomodoroWorkspaceId])

  useEffect(() => {
    if (!loaded) return
    let cancelled = false
    Promise.all([apiData.tasks.list(workspaceId), apiData.statuses.list()])
      .then(([tasks, statuses]) => {
        if (cancelled) return
        applyWorkspaceTaskData(tasks, statuses, workspaceId)
      })
      .catch((cause: unknown) => {
        if (!cancelled)
          setTaskLoadError(
            cause instanceof Error ? cause.message : 'Não foi possível carregar as tarefas.'
          )
      })
    return () => {
      cancelled = true
    }
  }, [applyWorkspaceTaskData, loaded, taskAttempt, workspaceId])

  useEffect(
    () =>
      subscribeWorkspaceData((change) => {
        if (change.workspaceId !== workspaceId) return
        const cached = getOwnCachedData(workspaceId)
        if (cached) applyWorkspaceTaskData(cached.tasks, cached.statuses, workspaceId)
      }),
    [applyWorkspaceTaskData, workspaceId]
  )

  useEffect(() => {
    if (!loaded) return
    const existingIds = new Set(workspaces.map((workspace) => workspace.id))
    let nextStore = storeRef.current
    for (const workspaceKey of Object.keys(nextStore.workspaces)) {
      if (!existingIds.has(workspaceKey))
        nextStore = removePomodoroWorkspaceState(nextStore, workspaceKey)
    }
    if (nextStore === storeRef.current) return
    void persistStore(nextStore).catch((cause: unknown) =>
      setError(
        cause instanceof Error
          ? cause.message
          : 'Não foi possível remover os Pomodoros de workspaces excluídos.'
      )
    )
  }, [loaded, persistStore, workspaces])

  const saveState = useCallback(
    async (next: PomodoroState): Promise<void> => {
      await saveWorkspaceState(workspaceId, next)
      setError('')
      setCompletionMessage('')
    },
    [saveWorkspaceState, workspaceId]
  )

  const runOperation = useCallback(async (operation: () => Promise<void>): Promise<boolean> => {
    if (operationBusy.current) return false
    operationBusy.current = true
    setSaving(true)
    try {
      await operation()
      return true
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível atualizar o Pomodoro.')
      return false
    } finally {
      operationBusy.current = false
      setSaving(false)
    }
  }, [])

  const pauseLinkedTracker = useCallback(
    async (taskId: string | null, endedAt?: string): Promise<void> => {
      if (!taskId) return
      const tracker = await apiData.tracker.get()
      if (
        tracker.active?.taskId === taskId &&
        (!endedAt || new Date(tracker.active.startedAt).getTime() < new Date(endedAt).getTime())
      )
        setCachedTracker(await apiData.tracker.pause(taskId, endedAt))
    },
    []
  )

  const startLinkedTracker = useCallback(async (taskId: string | null): Promise<void> => {
    if (!taskId) return
    const tracker = await apiData.tracker.get()
    if (tracker.active && tracker.active.taskId !== taskId)
      throw new Error('Pause o rastreamento de outra tarefa antes de iniciar este Pomodoro.')
    if (tracker.active?.taskId === taskId) setCachedTracker(await apiData.tracker.pause(taskId))
    setCachedTracker(await apiData.tracker.start(taskId))
  }, [])

  const notifyCompletion = useCallback(async (message: string): Promise<void> => {
    try {
      await notify({
        title: 'Pomodoro concluído',
        description: message,
        sound: 'pomodoro'
      })
    } catch (cause) {
      setError(
        `Etapa concluída, mas ${cause instanceof Error ? cause.message : 'não foi possível emitir a notificação.'}`
      )
    }
  }, [])

  const finishPhaseFor = useCallback(
    async (targetWorkspaceId: string): Promise<void> => {
      if (finishing.current || operationBusy.current) return
      const current = getPomodoroStoreState(storeRef.current, targetWorkspaceId)
      if (current.endsAt === null) return
      finishing.current = true
      const next = completePomodoroPhase(current)
      const completed = await runOperation(async () => {
        if (current.phase === 'focus' && current.endsAt !== null)
          await pauseLinkedTracker(current.taskId, new Date(current.endsAt).toISOString())
        await saveWorkspaceState(targetWorkspaceId, next)
      })
      if (completed) {
        const message =
          current.phase === 'focus'
            ? 'Sessão de foco concluída. Hora de fazer uma pausa.'
            : current.pendingCycle
              ? 'Pausa concluída. Ciclo completo; pronto para voltar ao foco?'
              : 'Pausa concluída. Pronto para voltar ao foco?'
        if (targetWorkspaceId === workspaceIdRef.current) setCompletionMessage(message)
        onNotify(message)
        void notifyCompletion(message)
      }
      finishing.current = false
    },
    [notifyCompletion, onNotify, pauseLinkedTracker, runOperation, saveWorkspaceState]
  )

  useEffect(() => {
    if (!loaded || runningWorkspaceId === null) return
    const interval = window.setInterval(() => {
      const currentTime = Date.now()
      if (runningWorkspaceId === workspaceId) setNow(currentTime)
      const runningState = getPomodoroStoreState(storeRef.current, runningWorkspaceId)
      if (
        runningState.endsAt !== null &&
        getPomodoroRemainingSeconds(runningState, currentTime) === 0
      )
        void finishPhaseFor(runningWorkspaceId)
    }, 250)
    return () => window.clearInterval(interval)
  }, [finishPhaseFor, loaded, runningWorkspaceId, workspaceId])

  async function toggleTimer(): Promise<void> {
    if (saving || !loaded || lockedByOther) return
    const current = getPomodoroStoreState(storeRef.current, workspaceId)
    if (current.endsAt !== null && getPomodoroRemainingSeconds(current, Date.now()) === 0) {
      await finishPhaseFor(workspaceId)
      return
    }
    await runOperation(async () => {
      if (current.endsAt !== null) {
        const remainingSeconds = getPomodoroRemainingSeconds(current, Date.now())
        if (current.phase === 'focus') await pauseLinkedTracker(current.taskId)
        try {
          await saveState({ ...current, remainingSeconds, endsAt: null })
        } catch (cause) {
          if (current.phase === 'focus') {
            try {
              await startLinkedTracker(current.taskId)
            } catch (rollbackError) {
              const message = cause instanceof Error ? cause.message : 'Falha ao salvar o Pomodoro.'
              throw new Error(
                `${message} Não foi possível retomar o rastreamento: ${String(rollbackError)}`,
                { cause: rollbackError }
              )
            }
          }
          throw cause
        }
        return
      }
      if (current.phase === 'focus' && current.taskId) {
        if (!workspaceTaskOptions.some((option) => option.value === current.taskId)) {
          if (workspaceTaskLabels[current.taskId] === undefined) {
            await saveState({ ...current, taskId: null })
            throw new Error(
              'O vínculo com a tarefa não está mais disponível. Escolha outra tarefa ou deixe sem vínculo.'
            )
          }
          throw new Error(
            'A tarefa vinculada não está disponível. Escolha outra tarefa ou remova o vínculo.'
          )
        }
        await startLinkedTracker(current.taskId)
      }
      try {
        await saveState({
          ...current,
          endsAt: Date.now() + current.remainingSeconds * 1000
        })
      } catch (cause) {
        if (current.phase === 'focus') {
          try {
            await pauseLinkedTracker(current.taskId)
          } catch (rollbackError) {
            const message = cause instanceof Error ? cause.message : 'Falha ao salvar o Pomodoro.'
            throw new Error(
              `${message} Não foi possível pausar o rastreamento: ${String(rollbackError)}`,
              { cause: rollbackError }
            )
          }
        }
        throw cause
      }
      setNow(Date.now())
    })
  }

  async function selectPhase(phase: PomodoroPhase): Promise<void> {
    if (lockedByOther) return
    const current = getPomodoroStoreState(storeRef.current, workspaceId)
    if (
      saving ||
      current.endsAt !== null ||
      current.phase !== 'focus' ||
      phase !== getNextPomodoroBreakPhase(current)
    )
      return
    await runOperation(async () => {
      await saveState({
        ...current,
        phase,
        remainingSeconds: getPomodoroDurationSeconds(phase, current.durations),
        endsAt: null
      })
    })
  }

  async function skipBreak(): Promise<void> {
    if (lockedByOther) return
    const current = getPomodoroStoreState(storeRef.current, workspaceId)
    if (saving || !loaded || current.phase === 'focus') return
    await runOperation(async () => {
      await saveState(skipPomodoroBreak(current))
    })
  }

  async function resetTimer(): Promise<void> {
    if (saving || lockedByOther) return
    const current = getPomodoroStoreState(storeRef.current, workspaceId)
    const wasRunning = current.endsAt !== null
    const reset = await runOperation(async () => {
      if (wasRunning && current.phase === 'focus') await pauseLinkedTracker(current.taskId)
      try {
        await saveState({
          ...current,
          remainingSeconds: getPomodoroDurationSeconds(current.phase, current.durations),
          endsAt: null
        })
      } catch (cause) {
        if (wasRunning && current.phase === 'focus') {
          try {
            await startLinkedTracker(current.taskId)
          } catch (rollbackError) {
            const message = cause instanceof Error ? cause.message : 'Falha ao salvar o Pomodoro.'
            throw new Error(
              `${message} Não foi possível retomar o rastreamento: ${String(rollbackError)}`,
              { cause: rollbackError }
            )
          }
        }
        throw cause
      }
    })
    if (reset) finishing.current = false
  }

  async function updateDuration(phase: PomodoroPhase, duration: number): Promise<void> {
    if (saving || lockedByOther || state.endsAt !== null) return
    await runOperation(async () => {
      const current = getPomodoroStoreState(storeRef.current, workspaceId)
      const durations = { ...current.durations, [phase]: duration }
      await saveState({
        ...current,
        durations,
        remainingSeconds:
          current.phase === phase
            ? getPomodoroDurationSeconds(phase, durations)
            : current.remainingSeconds
      })
    })
  }

  async function updateLongBreakAfterCycles(cycles: number): Promise<void> {
    if (saving || lockedByOther || state.endsAt !== null) return
    await runOperation(async () => {
      const current = getPomodoroStoreState(storeRef.current, workspaceId)
      await saveState({ ...current, longBreakAfterCycles: cycles })
    })
  }

  async function updateTask(taskId: string): Promise<void> {
    if (saving || lockedByOther || state.endsAt !== null) return
    await runOperation(async () => {
      const current = getPomodoroStoreState(storeRef.current, workspaceId)
      await saveState({ ...current, taskId: taskId || null })
    })
  }

  const remaining = getPomodoroRemainingSeconds(state, now)
  const total = getPomodoroDurationSeconds(state.phase, state.durations)
  const progress = ((total - remaining) / total) * 100
  const minutes = Math.floor(remaining / 60)
  const seconds = remaining % 60
  const activePhase = phaseOptions.find((phase) => phase.id === state.phase)!
  const visibleBreakPhase = state.phase === 'focus' ? getNextPomodoroBreakPhase(state) : state.phase
  const visiblePhaseOptions = phaseOptions.filter(
    ({ id }) => id === 'focus' || id === visibleBreakPhase
  )
  const linkedTaskLabel = state.taskId ? (workspaceTaskLabels[state.taskId] ?? null) : null
  const linkedTaskSelectLabel = state.taskId
    ? (workspaceTaskOptions.find(({ value }) => value === state.taskId)?.label ??
      linkedTaskLabel ??
      'Sem tarefa vinculada')
    : undefined
  const completedCycles = getCompletedPomodoroCycles(state)
  const cycleScopeLabel =
    state.taskId === null ? 'geral' : (linkedTaskLabel ?? 'atividade vinculada')

  if (!active) return null

  if (loadingError)
    return (
      <section className="page-section pomodoro-page" aria-labelledby="page-title">
        <div className="page-heading">
          <div>
            <p className="eyebrow">RITMO DE TRABALHO</p>
            <h1 id="page-title">Pomodoro</h1>
            <p className="page-description">Trabalhe em blocos e faça pausas com intenção.</p>
          </div>
        </div>
        <p className="setting-feedback error" role="alert">
          {loadingError}
        </p>
        <Button type="button" data-sound="confirm" onClick={() => setAttempt((value) => value + 1)}>
          Tentar novamente
        </Button>
      </section>
    )

  return (
    <section className="page-section pomodoro-page" aria-labelledby="page-title">
      <div className="page-heading">
        <div>
          <p className="eyebrow">RITMO DE TRABALHO</p>
          <h1 id="page-title">Pomodoro</h1>
          <p className="page-description">Trabalhe em blocos e faça pausas com intenção.</p>
        </div>
      </div>

      {lockedByOther && runningWorkspaceName && (
        <div className="pomodoro-workspace-lock" role="status">
          <span className="pomodoro-workspace-lock-icon" aria-hidden="true">
            <LockKeyhole size={18} />
          </span>
          <div>
            <strong>Pomodoro em execução em {runningWorkspaceName}</strong>
            <p>
              Volte para esse workspace para pausar ou encerrar o Pomodoro. Neste workspace, os
              controles e as configurações ficam bloqueados enquanto ele estiver em execução.
            </p>
          </div>
        </div>
      )}

      <div
        className={`pomodoro-card${state.endsAt !== null && !lockedByOther ? ' is-running' : ''}${
          lockedByOther ? ' is-locked' : ''
        }`}
        aria-disabled={lockedByOther}
      >
        <div className="pomodoro-phase-selector" role="group" aria-label="Etapa do Pomodoro">
          {visiblePhaseOptions.map((phase) => (
            <Button
              key={phase.id}
              variant={state.phase === phase.id ? 'secondary' : 'ghost'}
              type="button"
              aria-pressed={state.phase === phase.id}
              disabled={
                !loaded ||
                saving ||
                lockedByOther ||
                state.endsAt !== null ||
                (state.phase === 'focus' && phase.id !== 'focus') ||
                (state.phase !== 'focus' && phase.id === 'focus')
              }
              onClick={() => void selectPhase(phase.id)}
            >
              {phase.label}
            </Button>
          ))}
        </div>

        <div
          className="pomodoro-clock"
          style={{ '--pomodoro-progress': `${progress}%` } as React.CSSProperties}
        >
          <div className="pomodoro-clock-face">
            <span className="pomodoro-phase-label">{activePhase.shortLabel}</span>
            <span
              className="pomodoro-time"
              role="timer"
              aria-label={`${activePhase.shortLabel}: ${minutes} minutos e ${seconds} segundos restantes`}
            >
              {String(minutes).padStart(2, '0')}:{String(seconds).padStart(2, '0')}
            </span>
            <span className="pomodoro-session-count">
              {completedCycles} {completedCycles === 1 ? 'ciclo' : 'ciclos'} concluídos ·{' '}
              {cycleScopeLabel}
            </span>
          </div>
        </div>

        <div className="pomodoro-controls">
          <Button
            variant="primary"
            className="pomodoro-start-button"
            type="button"
            data-sound="confirm"
            disabled={
              saving || !loaded || lockedByOther || (state.endsAt !== null && remaining === 0)
            }
            onClick={() => void toggleTimer()}
          >
            {state.endsAt !== null ? <Pause size={16} /> : <Play size={16} />}
            {state.endsAt !== null
              ? 'Pausar'
              : state.phase === 'focus'
                ? 'Iniciar foco'
                : 'Iniciar pausa'}
          </Button>
          <Button
            variant="outline"
            type="button"
            aria-label="Reiniciar etapa"
            title="Reiniciar etapa"
            disabled={!loaded || saving || lockedByOther}
            onClick={() => void resetTimer()}
          >
            <RotateCcw size={15} />
            Reiniciar
          </Button>
          {state.phase !== 'focus' && (
            <Button
              variant="outline"
              type="button"
              disabled={!loaded || saving || lockedByOther}
              onClick={() => void skipBreak()}
            >
              <SkipForward size={15} />
              Pular pausa
            </Button>
          )}
        </div>

        <p className="pomodoro-guidance">
          {state.phase === 'focus'
            ? `${state.durations.focus} min de concentração · ${state.durations.shortBreak} min de pausa`
            : state.phase === 'shortBreak'
              ? 'Uma pausa curta para recarregar'
              : 'Uma pausa mais longa para descansar'}
        </p>
      </div>

      {!lockedByOther && (
        <ContentSection
          title="Configurações do Pomodoro"
          className="pomodoro-settings-section"
          collapsible
        >
          <p className="setting-description">
            Escolha a duração das etapas, quantos ciclos completos antecedem a pausa longa e, se
            quiser, vincule uma tarefa.
          </p>
          <div className="pomodoro-duration-grid">
            {phaseOptions.map((phase) => (
              <label className="pomodoro-duration-field" key={phase.id}>
                <span>{phase.label}</span>
                <span className="pomodoro-duration-control">
                  <NumberInput
                    label={`Duração de ${phase.label.toLocaleLowerCase('pt-BR')}`}
                    value={state.durations[phase.id]}
                    min={1}
                    max={180}
                    disabled={!loaded || saving || state.endsAt !== null}
                    onChange={(duration) => void updateDuration(phase.id, duration)}
                  />
                  <span className="pomodoro-duration-unit">min</span>
                </span>
              </label>
            ))}
          </div>
          <div className="pomodoro-cycle-setting">
            <div>
              <span className="preference-label">Pausa longa após</span>
              <p className="setting-description">
                A pausa longa substitui a curta no ciclo seguinte a essa quantidade de ciclos
                completos.
              </p>
            </div>
            <span className="pomodoro-duration-control">
              <NumberInput
                label="Ciclos completos antes da pausa longa"
                value={state.longBreakAfterCycles}
                min={1}
                max={12}
                disabled={!loaded || saving || state.endsAt !== null}
                onChange={(cycles) => void updateLongBreakAfterCycles(cycles)}
              />
              <span className="pomodoro-duration-unit">ciclos</span>
            </span>
          </div>
          <div className="pomodoro-task-setting">
            <div>
              <span className="preference-label">Tarefa vinculada (opcional)</span>
              <p className="setting-description">
                O rastreamento acompanha as sessões de foco; pausas não entram na contagem.
              </p>
            </div>
            <SelectPicker
              label="Tarefa vinculada ao Pomodoro"
              value={state.taskId ?? ''}
              options={[{ value: '', label: 'Sem tarefa vinculada' }, ...workspaceTaskOptions]}
              selectedLabel={linkedTaskSelectLabel}
              disabled={!loaded || saving || state.endsAt !== null || state.pendingCycle !== null}
              onChange={(taskId) => void updateTask(taskId)}
            />
          </div>
          {taskLoadError && (
            <div className="pomodoro-task-error">
              <p className="setting-feedback error" role="alert">
                {taskLoadError}
              </p>
              <Button
                variant="outline"
                type="button"
                onClick={() => setTaskAttempt((value) => value + 1)}
              >
                Recarregar tarefas
              </Button>
            </div>
          )}
        </ContentSection>
      )}

      {error && (
        <p className="setting-feedback error pomodoro-feedback" role="alert">
          {error}
        </p>
      )}
      {completionMessage && (
        <p className="pomodoro-completion" role="status">
          {completionMessage}
        </p>
      )}
      {error && state.endsAt !== null && remaining === 0 && (
        <Button
          variant="outline"
          type="button"
          disabled={saving}
          onClick={() => {
            finishing.current = false
            void finishPhaseFor(runningWorkspaceId ?? workspaceId)
          }}
        >
          Tentar salvar conclusão
        </Button>
      )}
    </section>
  )
}
