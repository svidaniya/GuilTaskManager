import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { runInNewContext } from 'node:vm'
import { test } from 'node:test'
import ts from 'typescript'

const filename = resolve('src/renderer/src/features/tasks/taskUtils.ts')
const code = ts.transpileModule(readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
}).outputText
const module = { exports: {} }
runInNewContext(code, { module, exports: module.exports })
const { isDueToday } = module.exports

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
