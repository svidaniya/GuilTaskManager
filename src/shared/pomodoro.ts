export type PomodoroPhase = 'focus' | 'shortBreak' | 'longBreak'

export type PomodoroDurations = Record<PomodoroPhase, number>

export interface PomodoroState {
  phase: PomodoroPhase
  completedCyclesByTask: Record<string, number>
  pendingCycle: { taskId: string | null } | null
  remainingSeconds: number
  endsAt: number | null
  durations: PomodoroDurations
  longBreakAfterCycles: number
  taskId: string | null
}

export const POMODORO_STORAGE_KEY = 'pomodoro.state'

export const DEFAULT_POMODORO_DURATIONS: PomodoroDurations = {
  focus: 25,
  shortBreak: 5,
  longBreak: 15
}

export const DEFAULT_LONG_BREAK_AFTER_CYCLES = 3

export const DEFAULT_POMODORO_STATE: PomodoroState = {
  phase: 'focus',
  completedCyclesByTask: {},
  pendingCycle: null,
  remainingSeconds: DEFAULT_POMODORO_DURATIONS.focus * 60,
  endsAt: null,
  durations: DEFAULT_POMODORO_DURATIONS,
  longBreakAfterCycles: DEFAULT_LONG_BREAK_AFTER_CYCLES,
  taskId: null
}

export function getPomodoroDurationSeconds(
  phase: PomodoroPhase,
  durations: PomodoroDurations
): number {
  return durations[phase] * 60
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function validatePomodoroState(value: unknown): PomodoroState {
  if (!isRecord(value)) throw new Error('Dados do Pomodoro inválidos.')
  if (value.phase !== 'focus' && value.phase !== 'shortBreak' && value.phase !== 'longBreak')
    throw new Error('Etapa do Pomodoro inválida.')
  const taskId = value.taskId === undefined ? null : value.taskId
  if (taskId !== null && (typeof taskId !== 'string' || !taskId.trim()))
    throw new Error('Tarefa vinculada ao Pomodoro inválida.')
  const hasCompletedCycles = value.completedCyclesByTask !== undefined
  const rawCycles = hasCompletedCycles
    ? value.completedCyclesByTask
    : value.completedFocusSessionsByTask
  let completedCyclesByTask: Record<string, number>
  if (rawCycles === undefined) {
    const legacyCount = value.completedFocusSessions
    if (typeof legacyCount !== 'number' || !Number.isSafeInteger(legacyCount) || legacyCount < 0)
      throw new Error('Contagem de ciclos do Pomodoro inválida.')
    completedCyclesByTask = { '': legacyCount }
  } else {
    if (!isRecord(rawCycles)) throw new Error('Contagem de ciclos do Pomodoro inválida.')
    const counts: [string, number][] = []
    for (const [countTaskId, count] of Object.entries(rawCycles)) {
      if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0)
        throw new Error('Contagem de ciclos do Pomodoro inválida.')
      counts.push([countTaskId, count])
    }
    completedCyclesByTask = Object.fromEntries(counts)
  }
  const longBreakAfterCycles =
    value.longBreakAfterCycles === undefined
      ? DEFAULT_LONG_BREAK_AFTER_CYCLES
      : value.longBreakAfterCycles
  if (
    typeof longBreakAfterCycles !== 'number' ||
    !Number.isInteger(longBreakAfterCycles) ||
    longBreakAfterCycles < 1 ||
    longBreakAfterCycles > 12
  )
    throw new Error('A pausa longa deve ocorrer após 1 a 12 ciclos completos.')
  let pendingCycle: PomodoroState['pendingCycle']
  if (value.pendingCycle === undefined) {
    pendingCycle = value.phase === 'focus' ? null : { taskId }
    if (!hasCompletedCycles && pendingCycle) {
      const taskKey = taskId ?? ''
      const count = Object.prototype.hasOwnProperty.call(completedCyclesByTask, taskKey)
        ? completedCyclesByTask[taskKey]
        : 0
      if (count > 0) completedCyclesByTask = { ...completedCyclesByTask, [taskKey]: count - 1 }
    }
  } else if (value.pendingCycle === null) {
    pendingCycle = null
  } else {
    if (!isRecord(value.pendingCycle)) throw new Error('Ciclo pendente do Pomodoro inválido.')
    const pendingTaskId = value.pendingCycle.taskId
    if (pendingTaskId !== null && (typeof pendingTaskId !== 'string' || !pendingTaskId.trim()))
      throw new Error('Ciclo pendente do Pomodoro inválido.')
    pendingCycle = { taskId: pendingTaskId }
  }
  if (value.phase === 'focus' && pendingCycle !== null)
    throw new Error('O ciclo pendente não corresponde à etapa do Pomodoro.')
  const rawDurations = value.durations === undefined ? DEFAULT_POMODORO_DURATIONS : value.durations
  if (!isRecord(rawDurations)) throw new Error('Durações do Pomodoro inválidas.')
  const durations = {} as PomodoroDurations
  for (const phase of ['focus', 'shortBreak', 'longBreak'] as const) {
    const duration = rawDurations[phase]
    if (
      typeof duration !== 'number' ||
      !Number.isInteger(duration) ||
      duration < 1 ||
      duration > 180
    )
      throw new Error('Cada duração do Pomodoro deve estar entre 1 e 180 minutos.')
    durations[phase] = duration
  }
  if (
    typeof value.remainingSeconds !== 'number' ||
    !Number.isInteger(value.remainingSeconds) ||
    value.remainingSeconds < 1 ||
    value.remainingSeconds > getPomodoroDurationSeconds(value.phase, durations)
  )
    throw new Error('Tempo restante do Pomodoro inválido.')
  if (
    value.endsAt !== null &&
    (typeof value.endsAt !== 'number' || !Number.isSafeInteger(value.endsAt) || value.endsAt < 0)
  )
    throw new Error('Prazo do Pomodoro inválido.')
  return {
    phase: value.phase,
    completedCyclesByTask,
    pendingCycle,
    remainingSeconds: value.remainingSeconds,
    endsAt: value.endsAt,
    durations,
    longBreakAfterCycles,
    taskId
  }
}

export function getPomodoroRemainingSeconds(state: PomodoroState, now: number): number {
  return state.endsAt === null
    ? state.remainingSeconds
    : Math.max(0, Math.ceil((state.endsAt - now) / 1000))
}

export function getCompletedPomodoroCycles(state: PomodoroState): number {
  return getPomodoroCyclesForTask(state, state.taskId)
}

function getPomodoroCyclesForTask(state: PomodoroState, taskId: string | null): number {
  const scopeKey = taskId ?? ''
  return Object.prototype.hasOwnProperty.call(state.completedCyclesByTask, scopeKey)
    ? state.completedCyclesByTask[scopeKey]
    : 0
}

export function getNextPomodoroBreakPhase(state: PomodoroState): PomodoroPhase {
  const nextCycle = getCompletedPomodoroCycles(state) + 1
  return nextCycle % (state.longBreakAfterCycles + 1) === 0 ? 'longBreak' : 'shortBreak'
}

export function clearGeneralPomodoroCycles(state: PomodoroState): PomodoroState {
  const completedCyclesByTask = { ...state.completedCyclesByTask }
  delete completedCyclesByTask['']
  return {
    ...state,
    completedCyclesByTask
  }
}

export function completePomodoroPhase(state: PomodoroState): PomodoroState {
  if (state.phase === 'focus') {
    const phase = getNextPomodoroBreakPhase(state)
    return {
      ...state,
      phase,
      pendingCycle: { taskId: state.taskId },
      remainingSeconds: getPomodoroDurationSeconds(phase, state.durations),
      endsAt: null
    }
  }

  let completedCyclesByTask = state.completedCyclesByTask
  if (state.pendingCycle !== null) {
    const taskKey = state.pendingCycle.taskId ?? ''
    completedCyclesByTask = {
      ...completedCyclesByTask,
      [taskKey]: getPomodoroCyclesForTask(state, state.pendingCycle.taskId) + 1
    }
  }
  return {
    ...state,
    phase: 'focus',
    completedCyclesByTask,
    pendingCycle: null,
    remainingSeconds: getPomodoroDurationSeconds('focus', state.durations),
    endsAt: null
  }
}

export function skipPomodoroBreak(state: PomodoroState): PomodoroState {
  if (state.phase === 'focus') throw new Error('Não há uma pausa disponível para pular.')
  return completePomodoroPhase(state)
}
