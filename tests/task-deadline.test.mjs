import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { runInNewContext } from 'node:vm'
import { test } from 'node:test'
import ts from 'typescript'
import { load } from './helpers/load.mjs'

const filename = resolve('src/renderer/src/features/tasks/taskUtils.ts')
const code = ts.transpileModule(readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
}).outputText
const module = { exports: {} }
const fixedNow = new Date(2026, 10, 22, 12, 30).getTime()
runInNewContext(code, {
  module,
  exports: module.exports,
  require: (name) =>
    load(
      resolve(dirname(filename), name, name.endsWith('/i18n') ? 'index.ts' : '') +
        (name.endsWith('/i18n') ? '' : '.ts')
    )
})
const { getPresetDate, isDueToday } = module.exports

test('a deadline is highlighted as due today only until its exact time passes', () => {
  const dueAt = new Date(2026, 10, 21, 15, 0).toISOString()
  const beforeDeadline = new Date(2026, 10, 21, 14, 59).getTime()
  const atDeadline = new Date(2026, 10, 21, 15, 0).getTime()
  const afterDeadline = new Date(2026, 10, 21, 15, 1).getTime()
  const nextDay = new Date(2026, 10, 22, 9, 0).getTime()

  assert.equal(isDueToday(dueAt, beforeDeadline), true)
  assert.equal(isDueToday(dueAt, atDeadline), true)
  assert.equal(isDueToday(dueAt, afterDeadline), false)
  assert.equal(isDueToday(dueAt, nextDay), false)
})

test('past quick-date presets remain in the past at the configured work hour', () => {
  const presets = [
    ['yesterday', 1],
    ['dayBeforeYesterday', 2],
    ['lastWeek', 7],
    ['twoWeeksAgo', 14],
    ['fourWeeksAgo', 28]
  ]

  for (const [preset, daysAgo] of presets) {
    for (const [field, hour] of [
      ['start', 9],
      ['due', 17]
    ]) {
      const expected = new Date(fixedNow)
      expected.setDate(expected.getDate() - daysAgo)
      expected.setHours(hour, 0, 0, 0)
      assert.equal(
        new Date(getPresetDate(preset, field, fixedNow)).getTime(),
        expected.getTime(),
        `${preset} should retain its past date for ${field}`
      )
    }
  }
})
