import { load } from './helpers/load.mjs'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'

const { readApiConfig } = load('src/config/api.ts')
const tokenStore = load('src/services/syncToken.service.ts')
const directory = mkdtempSync(join(tmpdir(), 'guil-sync-token-'))
const config = readApiConfig({ userDataPath: directory })
const profileId = '11111111-1111-4111-8111-111111111111'
const token = 't'.repeat(86)
let available = true

tokenStore.configure(config)
tokenStore.setSafeStorage({
  isAvailable: () => available,
  encrypt: (text) => Buffer.from(Buffer.from(text, 'utf8').toString('base64'), 'utf8'),
  decrypt: (buffer) => Buffer.from(buffer.toString('utf8'), 'base64').toString('utf8')
})

after(() => {
  tokenStore.setSafeStorage(undefined)
  rmSync(directory, { recursive: true, force: true })
})

test('the token is stored encrypted and can be read and removed', async () => {
  assert.equal(await tokenStore.read(profileId), null)
  await tokenStore.write(profileId, token)
  assert.equal(tokenStore.exists(profileId), true)

  const filePath = join(directory, 'api', 'profiles', `${profileId}.sync-token`)
  assert.equal(readFileSync(filePath, 'utf8').includes(token), false)
  assert.equal(await tokenStore.read(profileId), token)

  await tokenStore.remove(profileId)
  assert.equal(tokenStore.exists(profileId), false)
  assert.equal(await tokenStore.read(profileId), null)
})

test('unavailable safeStorage rejects writes and reports isAvailable false', async () => {
  available = false
  assert.equal(tokenStore.isAvailable(), false)
  await assert.rejects(tokenStore.write(profileId, token), /armazenamento seguro/)
  available = true
})
