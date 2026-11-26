/* eslint-disable @typescript-eslint/explicit-function-return-type -- Isolated HTTP fixture. */
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname, basename } from 'node:path'
import assert from 'node:assert/strict'
import { load } from './load.mjs'

export async function session() {
  const directory = mkdtempSync(join(tmpdir(), 'guil-http-test-'))
  const config = load('src/config/api.ts').readApiConfig({ userDataPath: directory })
  const api = await load('src/server.ts').startServer({ ...config, port: 0 })
  const previous = globalThis.window
  globalThis.window = { api: { getApiBaseUrl: async () => api.baseUrl } }
  const { data } = load('src/renderer/src/api/data.ts')
  const profile = await data.profiles.save({ name: 'Tests', avatar: null })
  await data.profiles.activate(profile.id)
  return {
    data,
    profile,
    api,
    directory,
    close: async () => {
      await api.close()
      globalThis.window = previous
      assert.equal(dirname(resolve(directory)), resolve(tmpdir()))
      assert.ok(basename(directory).startsWith('guil-http-test-'))
      rmSync(directory, { recursive: true, force: true })
    }
  }
}
export function content(title = 'Task') {
  return {
    title,
    description: '',
    priority: null,
    estimatedSeconds: null,
    tagIds: [],
    subtasks: [],
    startScheduleMode: null,
    startDayOffset: null,
    startFixedTime: null,
    startElapsedMinutes: null,
    dueScheduleMode: null,
    dueDayOffset: null,
    dueFixedTime: null,
    dueElapsedMinutes: null
  }
}
