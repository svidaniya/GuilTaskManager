import { test } from 'node:test'
import assert from 'node:assert/strict'
import { session } from './helpers/session.mjs'
import { load } from './helpers/load.mjs'

const { DEFAULT_PREFERENCES } = load('src/shared/preferences.ts')

test('o Geral mostra as tarefas de todos os workspaces sem mudar o isolamento', async () => {
  const app = await session()
  try {
    const { data } = app
    const college = await data.workspaces.create({
      name: 'Faculdade',
      icon: 'GraduationCap',
      description: ''
    })
    await data.tasks.create({ title: 'Da faculdade' }, college.id)
    await data.tasks.create({ title: 'Do geral' })

    const titles = async (id) => (await data.tasks.listView(id)).map((task) => task.title).sort()
    assert.deepEqual(await titles('general'), ['Da faculdade', 'Do geral'])
    assert.deepEqual(await titles(college.id), ['Da faculdade'])
    assert.deepEqual(
      (await data.tasks.list()).map((task) => task.title),
      ['Do geral']
    )

    // Filtros e agrupamento por workspace ficam fora do pacote e sobrevivem à importação.
    const { api, profile } = app
    const call = async (path, body) => {
      const response = await fetch(api.baseUrl + path, {
        method: body ? 'POST' : 'GET',
        headers: { 'Content-Type': 'application/json', 'X-Profile-Id': profile.id },
        body: body && JSON.stringify(body)
      })
      const json = await response.json()
      assert.ok(response.ok, JSON.stringify(json))
      return json.data
    }
    const taskOrganization = { field: 'createdAt', direction: 'asc', groupBy: 'workspace' }
    const filters = { general: { query: 'mercado' } }
    await data.storage.set('app.preferences', { ...DEFAULT_PREFERENCES, taskOrganization })
    await data.storage.set('guil.taskFilters', filters)

    const exported = await call('/profile/export')
    assert.equal(exported.formatVersion, 3)
    assert.equal(exported.settings['guil.taskFilters'], undefined)
    assert.equal(exported.settings['app.preferences'].taskOrganization, undefined)

    await call('/profile/import', exported)
    assert.deepEqual(await data.storage.get('guil.taskFilters'), filters)
    const preferences = await data.storage.get('app.preferences')
    assert.equal(preferences.taskOrganization.groupBy, 'workspace')
  } finally {
    await app.close()
  }
})
