import { data as apiData } from '../api/data'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Pause, Play, RotateCcw, SkipForward } from 'lucide-react'
import {
  completePomodoroPhase,
  clearGeneralPomodoroCycles,
  DEFAULT_POMODORO_STATE,
  getCompletedPomodoroCycles,
  getNextPomodoroBreakPhase,
  getPomodoroDurationSeconds,
  getPomodoroRemainingSeconds,
  POMODORO_STORAGE_KEY,
  skipPomodoroBreak,
  validatePomodoroState,
  type PomodoroPhase,
  type PomodoroState
} from '../../../shared/pomodoro'
import { Button, ContentSection, NumberInput, SelectPicker } from '../components/ui'
import { notify } from '../services/notifications'
import { useActiveWorkspace, useWorkspaces } from '../features/workspaces/workspaceContext'
import { getCachedWorkspaceData } from '../features/workspaces/workspaceDataCache'
import type { Task } from '../../../shared/task'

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

export function PomodoroPage({
  active,
  onNotify
}: {
  active: boolean
  onNotify: (message: string) => void
}): React.JSX.Element | null {
  const { id: workspaceId } = useActiveWorkspace()
  const { setPomodoroRunning, registerPomodoroReset } = useWorkspaces()
  const [state, setState] = useState<PomodoroState>(DEFAULT_POMODORO_STATE)
  const [loaded, setLoaded] = useState(false)
  const [loadingError, setLoadingError] = useState('')
  const [error, setError] = useState('')
  const [now, setNow] = useState(0)
  const [saving, setSaving] = useState(false)
  const [completionMessage, setCompletionMessage] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [initialTaskSnapshot] = useState(() => {
    const cached = getCachedWorkspaceData(workspaceId)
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
  const stateRef = useRef(state)
  const previousWorkspaceRef = useRef(workspaceId)
  const finishing = useRef(false)
  const operationBusy = useRef(false)
  const workspaceTaskOptions = taskDataWorkspaceId === workspaceId ? taskOptions : []
  const workspaceTaskLabels = taskDataWorkspaceId === workspaceId ? taskLabels : {}

  useEffect(() => {
    let cancelled = false
    apiData.storage
      .get(POMODORO_STORAGE_KEY)
      .then((stored) => {
        let next = clearGeneralPomodoroCycles(
          stored === null ? DEFAULT_POMODORO_STATE : validatePomodoroState(stored)
        )
        const cached = getCachedWorkspaceData(workspaceId)
        if (cached && next.taskId !== null && !containsTask(cached.tasks, next.taskId)) {
          next = { ...next, taskId: null }
          void apiData.storage
            .set(POMODORO_STORAGE_KEY, clearGeneralPomodoroCycles(next))
            .catch(() => undefined)
        }
        if (!cancelled) {
          stateRef.current = next
          setState(next)
          setLoaded(true)
          setPomodoroRunning(next.endsAt !== null)
          setLoadingError('')
          setNow(Date.now())
        }
      })
      .catch((cause: unknown) => {
        if (!cancelled) {
          setPomodoroRunning(false)
          setLoadingError(
            cause instanceof Error ? cause.message : 'Não foi possível carregar o Pomodoro.'
          )
        }
      })
    return () => {
      cancelled = true
    }
  }, [attempt, setPomodoroRunning])

  useEffect(() => {
    if (!loaded) return
    let cancelled = false
    Promise.all([apiData.tasks.list(workspaceId), apiData.statuses.list()])
      .then(([tasks, statuses]) => {
        if (cancelled) return
        const terminalStatuses = new Set(
          statuses
            .filter((status) => status.isCompleted || status.isCancelled)
            .map(({ name }) => name)
        )
        const options: { value: string; label: string }[] = []
        for (const task of tasks) {
          if (terminalStatuses.has(task.status)) continue
          options.push({ value: task.id, label: task.title })
        }
        setTaskOptions(options)
        setTaskLabels(collectTaskLabels(tasks))
        setTaskDataWorkspaceId(workspaceId)
        setTaskLoadError('')
        const current = stateRef.current
        if (current.taskId !== null && !containsTask(tasks, current.taskId)) {
          const normalized = { ...current, taskId: null }
          stateRef.current = normalized
          setState(normalized)
          void apiData.storage
            .set(POMODORO_STORAGE_KEY, clearGeneralPomodoroCycles(normalized))
            .catch((cause: unknown) =>
              setError(
                cause instanceof Error
                  ? cause.message
                  : 'Não foi possível salvar a alteração do Pomodoro.'
              )
            )
        }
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
  }, [loaded, taskAttempt, workspaceId])

  const saveState = useCallback(
    async (next: PomodoroState): Promise<void> => {
      await apiData.storage.set(POMODORO_STORAGE_KEY, clearGeneralPomodoroCycles(next))
      stateRef.current = next
      setState(next)
      setPomodoroRunning(next.endsAt !== null)
      setError('')
      setCompletionMessage('')
    },
    [setPomodoroRunning]
  )

  useEffect(() => {
    if (!loaded || previousWorkspaceRef.current === workspaceId) return
    previousWorkspaceRef.current = workspaceId
    const current = stateRef.current
    if (current.taskId === null) return
    void saveState({ ...current, taskId: null }).catch((cause: unknown) => {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Não foi possível remover o vínculo da tarefa com o Pomodoro.'
      )
    })
  }, [loaded, workspaceId, saveState])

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
        await apiData.tracker.pause(taskId, endedAt)
    },
    []
  )

  const startLinkedTracker = useCallback(async (taskId: string | null): Promise<void> => {
    if (!taskId) return
    const tracker = await apiData.tracker.get()
    if (tracker.active && tracker.active.taskId !== taskId)
      throw new Error('Pause o rastreamento de outra tarefa antes de iniciar este Pomodoro.')
    if (tracker.active?.taskId === taskId) await apiData.tracker.pause(taskId)
    await apiData.tracker.start(taskId)
  }, [])

  const resetForWorkspaceSwitch = useCallback(async (): Promise<void> => {
    const current = stateRef.current
    const wasRunning = current.endsAt !== null
    if (wasRunning && current.phase === 'focus') await pauseLinkedTracker(current.taskId)
    try {
      await saveState({
        ...current,
        phase: 'focus',
        remainingSeconds: getPomodoroDurationSeconds('focus', current.durations),
        endsAt: null,
        taskId: null,
        pendingCycle: null
      })
      finishing.current = false
    } catch (cause) {
      if (wasRunning && current.phase === 'focus') {
        try {
          await startLinkedTracker(current.taskId)
        } catch {
          // Preserve the original reset failure for the confirmation dialog.
        }
      }
      throw cause
    }
  }, [pauseLinkedTracker, saveState, startLinkedTracker])

  useEffect(() => {
    if (!loaded) return
    return registerPomodoroReset(resetForWorkspaceSwitch)
  }, [loaded, registerPomodoroReset, resetForWorkspaceSwitch])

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

  const finishPhase = useCallback(async (): Promise<void> => {
    if (finishing.current || operationBusy.current) return
    finishing.current = true
    const current = stateRef.current
    const next = completePomodoroPhase(current)
    const completed = await runOperation(async () => {
      if (current.phase === 'focus' && current.endsAt !== null)
        await pauseLinkedTracker(current.taskId, new Date(current.endsAt).toISOString())
      await saveState(next)
    })
    if (completed) {
      const message =
        current.phase === 'focus'
          ? 'Sessão de foco concluída. Hora de fazer uma pausa.'
          : current.pendingCycle
            ? 'Pausa concluída. Ciclo completo; pronto para voltar ao foco?'
            : 'Pausa concluída. Pronto para voltar ao foco?'
      setCompletionMessage(message)
      onNotify(message)
      void notifyCompletion(message)
      finishing.current = false
    }
  }, [notifyCompletion, onNotify, pauseLinkedTracker, runOperation, saveState])

  useEffect(() => {
    if (!loaded || state.endsAt === null) return
    const interval = window.setInterval(() => {
      const currentTime = Date.now()
      setNow(currentTime)
      if (getPomodoroRemainingSeconds(stateRef.current, currentTime) === 0) void finishPhase()
    }, 250)
    return () => window.clearInterval(interval)
  }, [finishPhase, loaded, state.endsAt])

  async function toggleTimer(): Promise<void> {
    if (saving || !loaded) return
    const current = stateRef.current
    if (current.endsAt !== null && getPomodoroRemainingSeconds(current, Date.now()) === 0) {
      await finishPhase()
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
    const current = stateRef.current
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
    const current = stateRef.current
    if (saving || !loaded || current.phase === 'focus') return
    await runOperation(async () => {
      await saveState(skipPomodoroBreak(current))
    })
  }

  async function resetTimer(): Promise<void> {
    if (saving) return
    const current = stateRef.current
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
    if (saving || stateRef.current.endsAt !== null) return
    await runOperation(async () => {
      const current = stateRef.current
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
    if (saving || stateRef.current.endsAt !== null) return
    await runOperation(async () => {
      await saveState({ ...stateRef.current, longBreakAfterCycles: cycles })
    })
  }

  async function updateTask(taskId: string): Promise<void> {
    if (saving || stateRef.current.endsAt !== null) return
    await runOperation(async () => {
      await saveState({ ...stateRef.current, taskId: taskId || null })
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

      <div className={`pomodoro-card${state.endsAt !== null ? ' is-running' : ''}`}>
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
            disabled={saving || !loaded || (state.endsAt !== null && remaining === 0)}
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
            disabled={!loaded || saving}
            onClick={() => void resetTimer()}
          >
            <RotateCcw size={15} />
            Reiniciar
          </Button>
          {state.phase !== 'focus' && (
            <Button
              variant="outline"
              type="button"
              disabled={!loaded || saving}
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
            void finishPhase()
          }}
        >
          Tentar salvar conclusão
        </Button>
      )}
    </section>
  )
}
