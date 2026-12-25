import { load } from './helpers/load.mjs'
import assert from 'node:assert/strict'
import { createCipheriv, hkdfSync, randomBytes } from 'node:crypto'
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

test('compresses the JSON and still reads uncompressed packages', () => {
  const items = Array.from({ length: 500 }, (_, index) => ({
    id: index,
    title: 'Tarefa',
    note: ''
  }))
  const json = JSON.stringify({ items })
  assert.ok(encrypt(json, TOKEN).length < json.length / 4)
  assert.equal(decrypt(encrypt(json, TOKEN), TOKEN), json)

  // Pacote no formato antigo (versão 1, sem gzip), como o que já pode estar no servidor.
  const key = Buffer.from(
    hkdfSync('sha256', TOKEN, 'guilsync-aes-256-gcm', 'guilsync-profile-json-v1', 32)
  )
  const nonce = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, nonce)
  const body = Buffer.concat([cipher.update(json, 'utf8'), cipher.final()])
  const old = Buffer.concat([Buffer.from([1]), nonce, cipher.getAuthTag(), body])
  assert.equal(decrypt(old.toString('base64url'), TOKEN), json)
})
