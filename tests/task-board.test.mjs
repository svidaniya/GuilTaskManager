import { test } from 'node:test'
import assert from 'node:assert/strict'
import { session } from './helpers/session.mjs'
import { load } from './helpers/load.mjs'

const { validateBoardContent, youtubeVideoId } = load('src/shared/board.ts')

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

test('reconhece os formatos de endereço do YouTube e recusa o resto', () => {
  for (const url of [
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10s',
    'https://youtu.be/dQw4w9WgXcQ?si=abc',
    'https://youtube.com/shorts/dQw4w9WgXcQ',
    'https://m.youtube.com/live/dQw4w9WgXcQ'
  ])
    assert.equal(youtubeVideoId(url), 'dQw4w9WgXcQ', url)
  for (const url of [
    'https://example.com/watch?v=dQw4w9WgXcQ',
    'https://youtube.com.example.com/watch?v=dQw4w9WgXcQ',
    'https://youtu.be/curto',
    'javascript:alert(1)',
    ''
  ])
    assert.equal(youtubeVideoId(url), null, url)
})

test('recusa endereços fora da web e ligações inválidas', () => {
  const invalid = (content) => assert.throws(() => validateBoardContent(content))
  invalid({ items: [item('a', { url: 'javascript:alert(1)' })], links: [] })
  invalid({ items: [item('a'), item('a')], links: [] })
  invalid({ items: [item('a')], links: [{ id: 'l', from: 'a', to: 'b' }] })
  invalid({
    items: [item('a'), item('b')],
    links: [
      { id: 'l', from: 'a', to: 'b' },
      { id: 'm', from: 'b', to: 'a' }
    ]
  })
})

test('aceita murais com milhares de blocos e ligações', () => {
  const total = 3000
  const items = Array.from({ length: total }, (_, index) =>
    item(`n${index}`, { x: (index % 60) * 300, y: Math.floor(index / 60) * 200 })
  )
  const links = Array.from({ length: total }, (_, index) => ({
    id: `l${index}`,
    from: `n${index}`,
    to: `n${(index + 1) % total}`
  }))
  const content = validateBoardContent({ items, links })
  assert.equal(content.items.length, total)
  assert.equal(content.links.length, total)
  assert.throws(() =>
    validateBoardContent({
      items: [...items, ...Array.from({ length: 2001 }, (_, index) => item(`x${index}`))],
      links: []
    })
  )
})

test('o mural é salvo por tarefa, sai junto com ela e aceita pacotes antigos', async () => {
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
    const task = await data.tasks.create({ title: 'Com mural' })
    assert.deepEqual(await data.boards.get(task.id), { items: [], links: [] })

    const content = {
      items: [
        item('a', {
          type: 'checklist',
          entries: [{ id: 'e', text: 'Passo', done: true }]
        }),
        item('b', { type: 'youtube', url: 'https://youtu.be/dQw4w9WgXcQ' })
      ],
      links: [{ id: 'l', from: 'a', to: 'b', fromSide: 'bottom', toSide: 'left' }]
    }
    await data.boards.save(task.id, content)
    assert.deepEqual(await data.boards.get(task.id), content)
    assert.deepEqual(await data.boards.taskIds(), [task.id])

    const exported = await call('/profile/export')
    assert.equal(exported.taskBoards.length, 1)

    // Um pacote do formato 2 não tem murais e continua sendo importado.
    const previous = { ...exported, formatVersion: 2 }
    delete previous.taskBoards
    await call('/profile/import', previous)
    assert.deepEqual(await data.boards.get(task.id), { items: [], links: [] })
    await call('/profile/import', exported)
    assert.deepEqual(await data.boards.get(task.id), content)

    await data.tasks.delete(task.id)
    assert.deepEqual((await call('/profile/export')).taskBoards, [])
  } finally {
    await app.close()
  }
})

test('aceita os campos dos blocos especiais e recusa valores fora do formato', () => {
  const content = {
    items: [
      item('t', { type: 'table', rows: [['a', 'b']] }),
      item('p', { type: 'progress', value: 3, total: 10 }),
      item('d', { type: 'date', date: '2026-12-31' }),
      item('f', { type: 'flashcard', answer: 'Sim' }),
      item('r', { type: 'taskref', ref: '' })
    ],
    links: []
  }
  assert.deepEqual(validateBoardContent(content), content)
  for (const extra of [{ date: '31/12' }, { total: 0 }, { rows: ['a'] }])
    assert.throws(() => validateBoardContent({ items: [item('x', extra)], links: [] }))
})
