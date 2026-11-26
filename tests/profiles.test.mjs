import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { existsSync } from 'node:fs'
import { session } from './helpers/session.mjs'
const fixture = await session()
const { data, profile } = fixture
after(fixture.close)

test('profile data persists independently and leaving pauses timers', async () => {
  const task = await data.tasks.create({ title: 'Private' })
  await data.storage.set('private', { profile: profile.id })
  await data.tracker.start(task.id)
  const other = await data.profiles.save({ name: 'Second', avatar: null })
  await data.profiles.activate(other.id)
  assert.equal((await data.tasks.list()).length, 0)
  assert.equal(await data.storage.get('private'), null)
  await data.profiles.activate(profile.id)
  assert.equal((await data.tasks.list())[0].id, task.id)
  assert.equal((await data.tracker.get()).active, null)
  await data.profiles.save({ name: 'Renamed', avatar: null }, other.id)
  assert.equal((await data.profiles.list()).find((item) => item.id === other.id).name, 'Renamed')
  assert.equal((await data.profiles.selected()).id, profile.id)
  await assert.rejects(data.profiles.save({ name: ' ', avatar: null }))
})
test('deleting profiles removes their new database and supports deleting the last profile', async () => {
  const path = await data.profiles.databasePath(profile.id)
  assert.equal(existsSync(path), true)
  await data.profiles.leave()
  await data.profiles.delete(profile.id)
  assert.equal(existsSync(path), false)
  for (const other of await data.profiles.list()) await data.profiles.delete(other.id)
  assert.equal((await data.profiles.list()).length, 0)
  assert.equal(await data.profiles.selected(), null)
  const fresh = await data.profiles.save({ name: 'Fresh', avatar: null })
  await data.profiles.activate(fresh.id)
  assert.equal((await data.tasks.list()).length, 0)
})
