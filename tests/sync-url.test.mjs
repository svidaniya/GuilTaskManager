import { load } from './helpers/load.mjs'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const { DEFAULT_PREFERENCES, validatePreferences } = load('src/shared/preferences.ts')
const { DEFAULT_SYNC_API_URL, isValidSyncToken, normalizeSyncApiUrl } = load('src/shared/sync.ts')

test('sync URL accepts https and local http, normalizing trailing slashes', () => {
  assert.equal(
    normalizeSyncApiUrl('https://sync.example.com/guilsync/'),
    'https://sync.example.com/guilsync'
  )
  assert.equal(normalizeSyncApiUrl('http://127.0.0.1:8000/'), 'http://127.0.0.1:8000')
  assert.equal(normalizeSyncApiUrl('http://localhost:8000'), 'http://localhost:8000')
  assert.equal(
    validatePreferences({ ...DEFAULT_PREFERENCES, syncApiUrl: 'https://sync.example.com' })
      .syncApiUrl,
    'https://sync.example.com'
  )
})

test('sync URL defaults and rejects unsafe or malformed values', () => {
  const withoutSync = { ...DEFAULT_PREFERENCES }
  delete withoutSync.syncApiUrl
  assert.equal(validatePreferences(withoutSync).syncApiUrl, DEFAULT_SYNC_API_URL)

  for (const [url, message] of [
    ['http://sync.example.com', /https/],
    ['ftp://sync.example.com', /http/],
    ['https://user:pass@sync.example.com', /usuário/],
    ['https://sync.example.com?token=1', /query/],
    ['', /Informe/]
  ]) {
    assert.throws(() => normalizeSyncApiUrl(url), message)
  }
})

test('token validation follows the API contract', () => {
  assert.equal(isValidSyncToken('f'.repeat(64)), true)
  assert.equal(isValidSyncToken('short'), false)
  assert.equal(isValidSyncToken('f'.repeat(64) + ' '), false)
  assert.equal(isValidSyncToken(null), false)
})
