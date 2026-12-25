import { test } from 'node:test'
import assert from 'node:assert/strict'
import { session, content } from './helpers/session.mjs'

test('a tarefa criada de um modelo nasce com o mural dele', async () => {
  const app = await session()
  try {
    const { data, api, profile } = app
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
    const board = {
      items: [
        {
          id: 'a',
          type: 'note',
          x: 0,
          y: 0,
          width: 260,
          height: 180,
          color: null,
          label: '',
          title: 'Passo a passo',
          text: '',
          url: '',
          entries: []
        }
      ],
      links: []
    }
    const template = await data.templates.save({
      name: 'Com mural',
      content: { ...content('Tarefa'), board }
    })
    assert.deepEqual(template.board, board)
    const task = await data.templates.createTask({ ...content('Tarefa'), board })
    assert.deepEqual(await data.boards.get(task.id), board)
    assert.deepEqual((await data.templates.duplicate(template.id)).board, board)

    const plain = await data.templates.save({ name: 'Sem mural', content: content('Outra') })
    const exported = await call('/profile/export')
    const byName = (name) => exported.taskTemplates.find((item) => item.name === name)
    assert.deepEqual(byName('Com mural').board, board)
    assert.equal('board' in byName('Sem mural'), false)
    await call('/profile/import', exported)
    const restored = await data.templates.list()
    assert.deepEqual(restored.find((item) => item.id === template.id).board, board)
    assert.equal(restored.find((item) => item.id === plain.id).board, null)

    // Um pacote sem mural nos modelos, como os da primeira 3.0.0-beta, continua entrando.
    const previous = {
      ...exported,
      formatVersion: exported.formatVersion,
      taskTemplates: exported.taskTemplates.map((item) => {
        const copy = { ...item }
        delete copy.board
        return copy
      })
    }
    await call('/profile/import', previous)
    assert.deepEqual(await data.boards.get(task.id), board)

    // Esvaziar o mural o tira do modelo.
    const cleared = await data.templates.save(
      { name: 'Com mural', content: { ...content('Tarefa'), board: null } },
      template.id
    )
    assert.equal(cleared.board, null)
  } finally {
    await app.close()
  }
})
