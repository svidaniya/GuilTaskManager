import { spawnSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import electron from 'electron'

// better-sqlite3 is rebuilt for Electron; run tests with that same native-module ABI.
const files =
  process.argv.length > 2
    ? process.argv.slice(2)
    : readdirSync(new URL('../tests/', import.meta.url))
        .filter((name) => name.endsWith('.test.mjs'))
        .map((name) => fileURLToPath(new URL(`../tests/${name}`, import.meta.url)))
const result = spawnSync(electron, ['--test', ...files], {
  stdio: 'inherit',
  env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }
})
if (result.error) throw result.error
process.exitCode = result.status ?? 1
