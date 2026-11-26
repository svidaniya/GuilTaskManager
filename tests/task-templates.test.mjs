import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { session, content } from './helpers/session.mjs'
const fixture = await session()
const { data } = fixture
after(fixture.close)

test('templates can be created, edited, duplicated, reopened and deleted', async () => {
  const template = await data.templates.save({ name: 'Travel', content: content('Plan travel') })
  await data.templates.save(
    { name: 'Travel edited', content: content('Plan travel edited') },
    template.id
  )
  const copy = await data.templates.duplicate(template.id)
  assert.equal(copy.name, 'Travel edited (cópia)')
  await data.profiles.leave()
  await data.profiles.activate(fixture.profile.id)
  assert.equal((await data.templates.list()).length, 2)
  await data.templates.delete(template.id)
  await data.templates.delete(copy.id)
  assert.equal((await data.templates.list()).length, 0)
})
test('instantiation copies content and children without sharing later edits', async () => {
  await data.tags.save({ name: 'Travel', color: '#123456' })
  const tag = (await data.tags.list())[0]
  const value = {
    ...content('Plan trip'),
    estimatedSeconds: 7200,
    priority: 'Alta',
    tagIds: [tag.id],
    subtasks: [{ title: 'Search destinations' }]
  }
  const template = await data.templates.save({ name: 'Trip', content: value })
  const first = await data.templates.createTask(value),
    second = await data.templates.createTask(value)
  assert.notEqual(first.id, second.id)
  assert.notEqual(first.subtasks[0].id, second.subtasks[0].id)
  assert.equal(first.tags[0].id, tag.id)
  assert.equal(first.subtasks[0].estimatedSeconds, null)
  assert.equal(first.completedAt, null)
  await data.templates.save(
    { name: template.name, content: content('Changed template') },
    template.id
  )
  await data.tasks.update(first.id, { title: 'Independent', tagIds: [] })
  assert.equal((await data.tasks.list()).find((task) => task.id === second.id).title, 'Plan trip')
  await data.templates.delete(template.id)
  assert.equal((await data.tracker.sessions.list(first.id)).length, 0)
})
test('deleting a tag cleans references in template content', async () => {
  await data.tags.save({ name: 'Temporary', color: '#3299aa' })
  const tag = (await data.tags.list()).find((item) => item.name === 'Temporary')
  const template = await data.templates.save({
    name: 'Tagged',
    content: { ...content(), tagIds: [tag.id] }
  })
  await data.tags.delete(tag.id)
  assert.deepEqual((await data.templates.list()).find((item) => item.id === template.id).tagIds, [])
})
