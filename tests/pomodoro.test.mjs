import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { runInNewContext } from 'node:vm'
import { test } from 'node:test'
import ts from 'typescript'
import { load } from './helpers/load.mjs'

const filename = resolve('src/shared/pomodoro.ts')
const code = ts.transpileModule(readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
}).outputText
const module = { exports: {} }
runInNewContext(code, {
  module,
  exports: module.exports,
  require: (name) =>
    load(
      resolve(dirname(filename), name, name.endsWith('/i18n') ? 'index.ts' : '') +
        (name.endsWith('/i18n') ? '' : '.ts')
    )
})
const {
  completePomodoroPhase,
  clearGeneralPomodoroCycles,
  createPomodoroStoreFromState,
  DEFAULT_LONG_BREAK_AFTER_CYCLES,
  DEFAULT_POMODORO_DURATIONS,
  DEFAULT_POMODORO_STATE,
  getNextPomodoroBreakPhase,
  getCompletedPomodoroCycles,
  getPomodoroDurationSeconds,
  getPomodoroRemainingSeconds,
  getPomodoroStoreState,
  getRunningPomodoroWorkspaceId,
  removePomodoroWorkspaceState,
  setPomodoroStoreState,
  skipPomodoroBreak,
  validatePomodoroState,
  validatePomodoroStore
} = module.exports

test('Pomodoro timer derives remaining time from its deadline and never goes negative', () => {
  const running = { ...DEFAULT_POMODORO_STATE, endsAt: 12_500 }
  assert.equal(getPomodoroRemainingSeconds(running, 10_000), 3)
  assert.equal(getPomodoroRemainingSeconds(running, 13_000), 0)
  assert.equal(getPomodoroRemainingSeconds(DEFAULT_POMODORO_STATE, 10_000), 1_500)
})

test('a cycle completes only after its break finishes', () => {
  const first = completePomodoroPhase(DEFAULT_POMODORO_STATE)
  assert.equal(first.phase, 'shortBreak')
  assert.equal(getCompletedPomodoroCycles(first), 0)
  assert.equal(
    first.remainingSeconds,
    getPomodoroDurationSeconds('shortBreak', DEFAULT_POMODORO_DURATIONS)
  )
  const firstCycle = completePomodoroPhase(first)
  assert.equal(firstCycle.phase, 'focus')
  assert.equal(getCompletedPomodoroCycles(firstCycle), 1)
  const skippedFirstBreak = skipPomodoroBreak(first)
  assert.equal(skippedFirstBreak.phase, 'focus')
  assert.equal(skippedFirstBreak.pendingCycle, null)
  assert.equal(getCompletedPomodoroCycles(skippedFirstBreak), 1)
  assert.throws(() => skipPomodoroBreak(DEFAULT_POMODORO_STATE))

  const customDurations = { ...DEFAULT_POMODORO_DURATIONS, shortBreak: 7 }
  const custom = completePomodoroPhase({
    ...DEFAULT_POMODORO_STATE,
    durations: customDurations,
    taskId: 'task-1'
  })
  assert.equal(custom.remainingSeconds, 7 * 60)
  assert.equal(custom.taskId, 'task-1')
  assert.equal(getCompletedPomodoroCycles(custom), 0)

  const thirdCycleComplete = {
    ...DEFAULT_POMODORO_STATE,
    completedCyclesByTask: { '': 3 }
  }
  assert.equal(getNextPomodoroBreakPhase(thirdCycleComplete), 'longBreak')
  const fourthFocusComplete = completePomodoroPhase(thirdCycleComplete)
  assert.equal(fourthFocusComplete.phase, 'longBreak')
  assert.equal(getCompletedPomodoroCycles(fourthFocusComplete), 3)
  assert.equal(
    fourthFocusComplete.remainingSeconds,
    getPomodoroDurationSeconds('longBreak', DEFAULT_POMODORO_DURATIONS)
  )
  const skippedLongBreak = skipPomodoroBreak(fourthFocusComplete)
  assert.equal(getCompletedPomodoroCycles(skippedLongBreak), 4)
  assert.equal(getNextPomodoroBreakPhase(skippedLongBreak), 'shortBreak')
  const fourthCycleComplete = completePomodoroPhase(fourthFocusComplete)
  assert.equal(getCompletedPomodoroCycles(fourthCycleComplete), 4)
  assert.equal(getNextPomodoroBreakPhase(fourthCycleComplete), 'shortBreak')
  assert.equal(
    getNextPomodoroBreakPhase({
      ...DEFAULT_POMODORO_STATE,
      completedCyclesByTask: { '': 2 },
      longBreakAfterCycles: 2
    }),
    'longBreak'
  )

  const taskFocusComplete = completePomodoroPhase({
    ...DEFAULT_POMODORO_STATE,
    taskId: 'task-1'
  })
  const completedForOriginalTask = completePomodoroPhase({
    ...taskFocusComplete,
    taskId: 'task-2'
  })
  assert.equal(completedForOriginalTask.completedCyclesByTask['task-1'], 1)
  assert.equal(completedForOriginalTask.completedCyclesByTask['task-2'], undefined)

  const standaloneBreak = completePomodoroPhase({
    ...DEFAULT_POMODORO_STATE,
    phase: 'shortBreak'
  })
  assert.equal(getCompletedPomodoroCycles(standaloneBreak), 0)
})

test('focus cycles and long-break cadence are independent for each task and general use', () => {
  const taskA = {
    ...DEFAULT_POMODORO_STATE,
    taskId: 'task-a',
    completedCyclesByTask: { '': 2, 'task-a': 3, 'task-b': 1 }
  }
  const taskAFocus = completePomodoroPhase(taskA)
  assert.equal(taskAFocus.phase, 'longBreak')
  assert.equal(getCompletedPomodoroCycles(taskAFocus), 3)
  const completedTaskA = completePomodoroPhase(taskAFocus)
  assert.equal(getCompletedPomodoroCycles(completedTaskA), 4)
  assert.equal(completedTaskA.completedCyclesByTask['task-b'], 1)

  const taskB = { ...taskA, taskId: 'task-b', phase: 'focus' }
  const taskBFocus = completePomodoroPhase(taskB)
  assert.equal(taskBFocus.phase, 'shortBreak')
  assert.equal(getCompletedPomodoroCycles(taskBFocus), 1)
  const completedTaskB = completePomodoroPhase(taskBFocus)
  assert.equal(getCompletedPomodoroCycles(completedTaskB), 2)

  const general = { ...taskA, taskId: null }
  assert.equal(getCompletedPomodoroCycles(general), 2)
  assert.equal(getCompletedPomodoroCycles({ ...DEFAULT_POMODORO_STATE, taskId: 'toString' }), 0)
  const cleared = clearGeneralPomodoroCycles(taskA)
  assert.equal(Object.hasOwn(cleared.completedCyclesByTask, ''), false)
  assert.equal(getCompletedPomodoroCycles({ ...cleared, taskId: null }), 0)
  assert.equal(getCompletedPomodoroCycles(cleared), 3)
  assert.equal(cleared.completedCyclesByTask['task-b'], 1)
})

test('persisted Pomodoro state is validated and invalid durations are rejected', () => {
  assert.equal(DEFAULT_POMODORO_STATE.longBreakAfterCycles, DEFAULT_LONG_BREAK_AFTER_CYCLES)
  assert.equal(
    JSON.stringify(validatePomodoroState(DEFAULT_POMODORO_STATE)),
    JSON.stringify(DEFAULT_POMODORO_STATE)
  )
  assert.throws(() => validatePomodoroState({ ...DEFAULT_POMODORO_STATE, remainingSeconds: 0 }))
  assert.throws(() => validatePomodoroState({ ...DEFAULT_POMODORO_STATE, phase: 'invalid' }))
  assert.throws(() =>
    validatePomodoroState({
      ...DEFAULT_POMODORO_STATE,
      durations: { ...DEFAULT_POMODORO_DURATIONS, focus: 181 }
    })
  )
  assert.throws(() =>
    validatePomodoroState({ ...DEFAULT_POMODORO_STATE, longBreakAfterCycles: 13 })
  )
  assert.throws(() =>
    validatePomodoroState({ ...DEFAULT_POMODORO_STATE, longBreakAfterCycles: null })
  )
  const legacyState = {
    ...DEFAULT_POMODORO_STATE,
    phase: 'shortBreak',
    taskId: 'task-1',
    remainingSeconds: DEFAULT_POMODORO_DURATIONS.shortBreak * 60,
    completedFocusSessionsByTask: { '': 6, 'task-1': 3 }
  }
  delete legacyState.completedCyclesByTask
  delete legacyState.pendingCycle
  delete legacyState.longBreakAfterCycles
  delete legacyState.durations
  const migrated = validatePomodoroState(legacyState)
  assert.equal(migrated.durations.focus, 25)
  assert.equal(migrated.longBreakAfterCycles, 3)
  assert.equal(migrated.pendingCycle.taskId, 'task-1')
  assert.equal(migrated.completedCyclesByTask['task-1'], 2)
  assert.equal(migrated.completedCyclesByTask[''], 6)
  assert.equal(
    getCompletedPomodoroCycles({
      ...clearGeneralPomodoroCycles(migrated),
      taskId: null
    }),
    0
  )
  assert.throws(() =>
    validatePomodoroState({
      ...DEFAULT_POMODORO_STATE,
      completedCyclesByTask: { 'task-1': -1 }
    })
  )
})

test('Pomodoro stores independent states per workspace with at most one running timer', () => {
  const general = {
    ...DEFAULT_POMODORO_STATE,
    taskId: 'task-general',
    remainingSeconds: 600,
    endsAt: 20_000,
    durations: { ...DEFAULT_POMODORO_DURATIONS, focus: 30 }
  }
  let store = createPomodoroStoreFromState('general', general)
  assert.equal(getRunningPomodoroWorkspaceId(store), 'general')
  assert.equal(getPomodoroStoreState(store, 'general').taskId, 'task-general')
  assert.equal(getPomodoroStoreState(store, 'work').taskId, null)
  assert.equal(getPomodoroStoreState(store, 'work').remainingSeconds, 30 * 60)

  const pausedWork = {
    ...getPomodoroStoreState(store, 'work'),
    taskId: 'task-work',
    remainingSeconds: 900,
    endsAt: null
  }
  store = setPomodoroStoreState(store, 'work', pausedWork)
  assert.equal(getPomodoroStoreState(store, 'work').taskId, 'task-work')
  assert.equal(getRunningPomodoroWorkspaceId(store), 'general')
  assert.throws(() =>
    setPomodoroStoreState(store, 'work', {
      ...pausedWork,
      endsAt: 30_000
    })
  )

  const pausedGeneral = { ...getPomodoroStoreState(store, 'general'), endsAt: null }
  store = setPomodoroStoreState(store, 'general', pausedGeneral)
  assert.equal(getRunningPomodoroWorkspaceId(store), null)
  store = setPomodoroStoreState(store, 'work', { ...pausedWork, endsAt: 30_000 })
  assert.equal(getRunningPomodoroWorkspaceId(store), 'work')
  assert.equal(validatePomodoroStore(store).workspaces.work.endsAt, 30_000)

  const shortened = setPomodoroStoreState(store, 'general', {
    ...pausedGeneral,
    durations: { ...pausedGeneral.durations, focus: 5 },
    remainingSeconds: 5 * 60
  })
  assert.equal(getPomodoroStoreState(shortened, 'general').remainingSeconds, 5 * 60)
  assert.equal(getPomodoroStoreState(shortened, 'work').remainingSeconds, 5 * 60)
  assert.equal(validatePomodoroStore(shortened).version, 1)

  store = removePomodoroWorkspaceState(store, 'work')
  assert.equal(getPomodoroStoreState(store, 'work').taskId, null)
  assert.equal(getRunningPomodoroWorkspaceId(store), null)
  assert.throws(() =>
    validatePomodoroStore({
      ...store,
      workspaces: {
        ...store.workspaces,
        a: { ...store.workspaces.general, endsAt: 1 },
        b: { ...store.workspaces.general, endsAt: 2 }
      }
    })
  )
})
