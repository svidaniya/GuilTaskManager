import { test } from 'node:test'
import assert from 'node:assert/strict'
import { session } from './helpers/session.mjs'

// Arquivo próprio: o cliente guarda o endereço da primeira API aberta no processo.
const item = (id, extra = {}) => ({
  id,
  type: 'note',
  x: 0,
  y: 0,
  width: 260,
  height: 180,
  color: null,
  label: '',
  title: '',
  text: '',
  url: '',
  entries: [],
  ...extra
})

test('salva, exporta e reimporta um mural maior que 4 MB', async () => {
  const app = await session()
  try {
    const { data, api, profile } = app
    const task = await data.tasks.create({ title: 'Mural grande' })
    const items = Array.from({ length: 1300 }, (_, index) =>
      item(`n${index}`, { text: 'x'.repeat(4000) })
    )
    await data.boards.save(task.id, { items, links: [] })
    assert.equal((await data.boards.get(task.id)).items.length, items.length)

    const headers = { 'Content-Type': 'application/json', 'X-Profile-Id': profile.id }
    const exported = await fetch(`${api.baseUrl}/profile/export`, { headers })
    const body = JSON.stringify((await exported.json()).data)
    assert.ok(body.length > 4 * 1024 * 1024)
    const imported = await fetch(`${api.baseUrl}/profile/import`, {
      method: 'POST',
      headers,
      body
    })
    assert.equal(imported.status, 200)
  } finally {
    await app.close()
  }
})
