import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { runInNewContext } from 'node:vm'
import { test } from 'node:test'
import ts from 'typescript'

const filename = resolve('src/shared/pomodoro.ts')
const code = ts.transpileModule(readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
}).outputText
const module = { exports: {} }
runInNewContext(code, { module, exports: module.exports })
const {
  completePomodoroPhase,
  DEFAULT_POMODORO_DURATIONS,
  DEFAULT_POMODORO_STATE,
  getPomodoroDurationSeconds,
  getPomodoroRemainingSeconds,
  validatePomodoroState
} = module.exports

test('Pomodoro timer derives remaining time from its deadline and never goes negative', () => {
  const running = { ...DEFAULT_POMODORO_STATE, endsAt: 12_500 }
  assert.equal(getPomodoroRemainingSeconds(running, 10_000), 3)
  assert.equal(getPomodoroRemainingSeconds(running, 13_000), 0)
  assert.equal(getPomodoroRemainingSeconds(DEFAULT_POMODORO_STATE, 10_000), 1_500)
})

test('completed focus sessions alternate breaks and schedule a long break every fourth cycle', () => {
  const first = completePomodoroPhase(DEFAULT_POMODORO_STATE)
  assert.equal(first.phase, 'shortBreak')
  assert.equal(first.completedFocusSessions, 1)
  assert.equal(
    first.remainingSeconds,
    getPomodoroDurationSeconds('shortBreak', DEFAULT_POMODORO_DURATIONS)
  )
  assert.equal(completePomodoroPhase(first).phase, 'focus')

  const customDurations = { ...DEFAULT_POMODORO_DURATIONS, shortBreak: 7 }
  const custom = completePomodoroPhase({
    ...DEFAULT_POMODORO_STATE,
    durations: customDurations,
    taskId: 'task-1'
  })
  assert.equal(custom.remainingSeconds, 7 * 60)
  assert.equal(custom.taskId, 'task-1')

  const fourth = completePomodoroPhase({
    ...DEFAULT_POMODORO_STATE,
    completedFocusSessions: 3
  })
  assert.equal(fourth.phase, 'longBreak')
  assert.equal(fourth.completedFocusSessions, 4)
  assert.equal(
    fourth.remainingSeconds,
    getPomodoroDurationSeconds('longBreak', DEFAULT_POMODORO_DURATIONS)
  )
})

test('persisted Pomodoro state is validated and invalid durations are rejected', () => {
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
  const legacyState = { ...DEFAULT_POMODORO_STATE }
  delete legacyState.durations
  delete legacyState.taskId
  const migrated = validatePomodoroState(legacyState)
  assert.equal(migrated.durations.focus, 25)
  assert.equal(migrated.taskId, null)
})
