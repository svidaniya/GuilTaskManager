export type PomodoroPhase = 'focus' | 'shortBreak' | 'longBreak'

export type PomodoroDurations = Record<PomodoroPhase, number>

export interface PomodoroState {
  phase: PomodoroPhase
  completedFocusSessions: number
  remainingSeconds: number
  endsAt: number | null
  durations: PomodoroDurations
  taskId: string | null
}

export const POMODORO_STORAGE_KEY = 'pomodoro.state'

export const DEFAULT_POMODORO_DURATIONS: PomodoroDurations = {
  focus: 25,
  shortBreak: 5,
  longBreak: 15
}

export const DEFAULT_POMODORO_STATE: PomodoroState = {
  phase: 'focus',
  completedFocusSessions: 0,
  remainingSeconds: DEFAULT_POMODORO_DURATIONS.focus * 60,
  endsAt: null,
  durations: DEFAULT_POMODORO_DURATIONS,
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
  if (
    typeof value.completedFocusSessions !== 'number' ||
    !Number.isSafeInteger(value.completedFocusSessions) ||
    value.completedFocusSessions < 0
  )
    throw new Error('Contagem de sessões do Pomodoro inválida.')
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
  const taskId = value.taskId === undefined ? null : value.taskId
  if (taskId !== null && (typeof taskId !== 'string' || !taskId.trim()))
    throw new Error('Tarefa vinculada ao Pomodoro inválida.')
  return {
    phase: value.phase,
    completedFocusSessions: value.completedFocusSessions,
    remainingSeconds: value.remainingSeconds,
    endsAt: value.endsAt,
    durations,
    taskId
  }
}

export function getPomodoroRemainingSeconds(state: PomodoroState, now: number): number {
  return state.endsAt === null
    ? state.remainingSeconds
    : Math.max(0, Math.ceil((state.endsAt - now) / 1000))
}

export function completePomodoroPhase(state: PomodoroState): PomodoroState {
  if (state.phase === 'focus') {
    const completedFocusSessions = state.completedFocusSessions + 1
    const phase = completedFocusSessions % 4 === 0 ? 'longBreak' : 'shortBreak'
    return {
      ...state,
      phase,
      completedFocusSessions,
      remainingSeconds: getPomodoroDurationSeconds(phase, state.durations),
      endsAt: null
    }
  }
  return {
    ...state,
    phase: 'focus',
    remainingSeconds: getPomodoroDurationSeconds('focus', state.durations),
    endsAt: null
  }
}
