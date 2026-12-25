import { tr } from './i18n'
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
export const POMODORO_WORKSPACES_STORAGE_KEY = 'pomodoro.workspaces'

export interface PomodoroSettings {
  durations: PomodoroDurations
  longBreakAfterCycles: number
}

export interface PomodoroWorkspaceSession {
  phase: PomodoroPhase
  completedCyclesByTask: Record<string, number>
  pendingCycle: { taskId: string | null } | null
  remainingSeconds: number
  endsAt: number | null
  taskId: string | null
}

export interface PomodoroStore {
  version: 1
  settings: PomodoroSettings
  workspaces: Record<string, PomodoroWorkspaceSession>
}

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
  if (!isRecord(value)) throw new Error(tr('pomodoro.dadosDoPomodoroInvalidos'))
  if (value.phase !== 'focus' && value.phase !== 'shortBreak' && value.phase !== 'longBreak')
    throw new Error(tr('pomodoro.etapaDoPomodoroInvalida'))
  const taskId = value.taskId === undefined ? null : value.taskId
  if (taskId !== null && (typeof taskId !== 'string' || !taskId.trim()))
    throw new Error(tr('pomodoro.tarefaVinculadaAoPomodoroInvalida'))
  const hasCompletedCycles = value.completedCyclesByTask !== undefined
  const rawCycles = hasCompletedCycles
    ? value.completedCyclesByTask
    : value.completedFocusSessionsByTask
  let completedCyclesByTask: Record<string, number>
  if (rawCycles === undefined) {
    const legacyCount = value.completedFocusSessions
    if (typeof legacyCount !== 'number' || !Number.isSafeInteger(legacyCount) || legacyCount < 0)
      throw new Error(tr('pomodoro.contagemDeCiclosDoPomodoro'))
    completedCyclesByTask = { '': legacyCount }
  } else {
    if (!isRecord(rawCycles)) throw new Error(tr('pomodoro.contagemDeCiclosDoPomodoro'))
    const counts: [string, number][] = []
    for (const [countTaskId, count] of Object.entries(rawCycles)) {
      if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0)
        throw new Error(tr('pomodoro.contagemDeCiclosDoPomodoro'))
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
    throw new Error(tr('pomodoro.aPausaLongaDeveOcorrer'))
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
    if (!isRecord(value.pendingCycle))
      throw new Error(tr('pomodoro.cicloPendenteDoPomodoroInvalido'))
    const pendingTaskId = value.pendingCycle.taskId
    if (pendingTaskId !== null && (typeof pendingTaskId !== 'string' || !pendingTaskId.trim()))
      throw new Error(tr('pomodoro.cicloPendenteDoPomodoroInvalido'))
    pendingCycle = { taskId: pendingTaskId }
  }
  if (value.phase === 'focus' && pendingCycle !== null)
    throw new Error(tr('pomodoro.oCicloPendenteNaoCorresponde'))
  const rawDurations = value.durations === undefined ? DEFAULT_POMODORO_DURATIONS : value.durations
  if (!isRecord(rawDurations)) throw new Error(tr('pomodoro.duracoesDoPomodoroInvalidas'))
  const durations = {} as PomodoroDurations
  for (const phase of ['focus', 'shortBreak', 'longBreak'] as const) {
    const duration = rawDurations[phase]
    if (
      typeof duration !== 'number' ||
      !Number.isInteger(duration) ||
      duration < 1 ||
      duration > 180
    )
      throw new Error(tr('pomodoro.cadaDuracaoDoPomodoroDeve'))
    durations[phase] = duration
  }
  if (
    typeof value.remainingSeconds !== 'number' ||
    !Number.isInteger(value.remainingSeconds) ||
    value.remainingSeconds < 1 ||
    value.remainingSeconds > getPomodoroDurationSeconds(value.phase, durations)
  )
    throw new Error(tr('pomodoro.tempoRestanteDoPomodoroInvalido'))
  if (
    value.endsAt !== null &&
    (typeof value.endsAt !== 'number' || !Number.isSafeInteger(value.endsAt) || value.endsAt < 0)
  )
    throw new Error(tr('pomodoro.prazoDoPomodoroInvalido'))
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
  if (state.phase === 'focus') throw new Error(tr('pomodoro.naoHaUmaPausaDisponivel'))
  return completePomodoroPhase(state)
}

function parsePomodoroSettings(value: unknown): PomodoroSettings {
  if (!isRecord(value)) throw new Error(tr('pomodoro.configuracoesDoPomodoroInvalidas'))
  const probe = validatePomodoroState({
    ...DEFAULT_POMODORO_STATE,
    remainingSeconds: 1,
    durations: value.durations,
    longBreakAfterCycles: value.longBreakAfterCycles
  })
  return {
    durations: probe.durations,
    longBreakAfterCycles: probe.longBreakAfterCycles
  }
}

function sessionFromState(state: PomodoroState): PomodoroWorkspaceSession {
  return {
    phase: state.phase,
    completedCyclesByTask: { ...state.completedCyclesByTask },
    pendingCycle: state.pendingCycle ? { taskId: state.pendingCycle.taskId } : null,
    remainingSeconds: state.remainingSeconds,
    endsAt: state.endsAt,
    taskId: state.taskId
  }
}

export function createDefaultPomodoroStore(): PomodoroStore {
  return {
    version: 1,
    settings: {
      durations: { ...DEFAULT_POMODORO_DURATIONS },
      longBreakAfterCycles: DEFAULT_LONG_BREAK_AFTER_CYCLES
    },
    workspaces: {}
  }
}

export function validatePomodoroStore(value: unknown): PomodoroStore {
  if (!isRecord(value) || value.version !== 1)
    throw new Error(tr('pomodoro.dadosDePomodoroPorWorkspace'))
  const settings = parsePomodoroSettings(value.settings)
  if (!isRecord(value.workspaces)) throw new Error(tr('pomodoro.workspacesDoPomodoroInvalidos'))
  const workspaces: Record<string, PomodoroWorkspaceSession> = {}
  let runningCount = 0
  for (const [workspaceId, rawSession] of Object.entries(value.workspaces)) {
    if (!workspaceId.trim() || !isRecord(rawSession))
      throw new Error(tr('pomodoro.sessaoDePomodoroPorWorkspace'))
    const state = validatePomodoroState({
      ...rawSession,
      durations: settings.durations,
      longBreakAfterCycles: settings.longBreakAfterCycles
    })
    if (state.endsAt !== null) runningCount += 1
    workspaces[workspaceId] = sessionFromState(state)
  }
  if (runningCount > 1) throw new Error(tr('pomodoro.naoPodeHaverMaisDe'))
  return { version: 1, settings, workspaces }
}

export function createPomodoroStoreFromState(
  workspaceId: string,
  state: PomodoroState
): PomodoroStore {
  if (!workspaceId.trim()) throw new Error(tr('pomodoro.workspaceDoPomodoroInvalido'))
  return {
    version: 1,
    settings: {
      durations: { ...state.durations },
      longBreakAfterCycles: state.longBreakAfterCycles
    },
    workspaces: { [workspaceId]: sessionFromState(state) }
  }
}

export function getPomodoroStoreState(store: PomodoroStore, workspaceId: string): PomodoroState {
  const session = store.workspaces[workspaceId]
  const durations = { ...store.settings.durations }
  if (!session) {
    return {
      ...DEFAULT_POMODORO_STATE,
      remainingSeconds: getPomodoroDurationSeconds('focus', durations),
      completedCyclesByTask: {},
      pendingCycle: null,
      durations,
      longBreakAfterCycles: store.settings.longBreakAfterCycles
    }
  }
  return {
    ...session,
    completedCyclesByTask: { ...session.completedCyclesByTask },
    pendingCycle: session.pendingCycle ? { taskId: session.pendingCycle.taskId } : null,
    durations,
    longBreakAfterCycles: store.settings.longBreakAfterCycles
  }
}

export function setPomodoroStoreState(
  store: PomodoroStore,
  workspaceId: string,
  state: PomodoroState
): PomodoroStore {
  if (!workspaceId.trim()) throw new Error(tr('pomodoro.workspaceDoPomodoroInvalido'))
  if (state.endsAt !== null) {
    const anotherRunning = Object.entries(store.workspaces).some(
      ([id, session]) => id !== workspaceId && session.endsAt !== null
    )
    if (anotherRunning) throw new Error(tr('pomodoro.jaExisteUmPomodoroEm'))
  }
  const durations = { ...state.durations }
  const workspaces: Record<string, PomodoroWorkspaceSession> = {}
  for (const [id, session] of Object.entries(store.workspaces)) {
    if (id === workspaceId) continue
    const fullDuration = getPomodoroDurationSeconds(session.phase, durations)
    workspaces[id] =
      session.remainingSeconds > fullDuration
        ? { ...session, remainingSeconds: fullDuration }
        : session
  }
  workspaces[workspaceId] = sessionFromState(state)
  return {
    version: 1,
    settings: {
      durations,
      longBreakAfterCycles: state.longBreakAfterCycles
    },
    workspaces
  }
}

export function getRunningPomodoroWorkspaceId(store: PomodoroStore): string | null {
  for (const [workspaceId, session] of Object.entries(store.workspaces)) {
    if (session.endsAt !== null) return workspaceId
  }
  return null
}

export function removePomodoroWorkspaceState(
  store: PomodoroStore,
  workspaceId: string
): PomodoroStore {
  if (!(workspaceId in store.workspaces)) return store
  const workspaces = { ...store.workspaces }
  delete workspaces[workspaceId]
  return { ...store, workspaces }
}
