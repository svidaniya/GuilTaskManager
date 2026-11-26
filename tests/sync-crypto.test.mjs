import { load } from './helpers/load.mjs'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const { encrypt, decrypt } = load('src/services/crypto.service.ts')

const TOKEN = 'a'.repeat(86)

test('encrypt/decrypt round trip uses a fresh nonce and hides the JSON', () => {
  const json = JSON.stringify({ title: 'Tarefa secreta', count: 2 })
  const first = encrypt(json, TOKEN)
  const second = encrypt(json, TOKEN)
  assert.notEqual(first, second)
  assert.equal(decrypt(first, TOKEN), json)
  assert.equal(decrypt(second, TOKEN), json)
  assert.equal(first.includes('Tarefa secreta'), false)
  assert.equal(first.includes(TOKEN), false)
})

test('wrong token, tampered package and unsupported version are rejected', () => {
  const packageText = encrypt('{"ok":true}', TOKEN)
  assert.throws(() => decrypt(packageText, `${TOKEN}x`), /Pacote de sincronização/)

  const tampered = Buffer.from(packageText, 'base64url')
  tampered[tampered.length - 1] ^= 0xff
  assert.throws(() => decrypt(tampered.toString('base64url'), TOKEN), /Pacote de sincronização/)

  const wrongVersion = Buffer.from(packageText, 'base64url')
  wrongVersion[0] = 99
  assert.throws(() => decrypt(wrongVersion.toString('base64url'), TOKEN), /Pacote de sincronização/)

  assert.throws(() => decrypt('nao-e-um-pacote', TOKEN), /Pacote de sincronização/)
})
