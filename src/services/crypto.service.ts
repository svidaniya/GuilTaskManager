import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto'
import { gunzipSync, gzipSync } from 'node:zlib'
import {
  SYNC_KEY_BYTES,
  SYNC_KEY_INFO,
  SYNC_KEY_SALT,
  SYNC_NONCE_BYTES,
  SYNC_PACKAGE_VERSION,
  SYNC_PLAIN_PACKAGE_VERSION,
  SYNC_TAG_BYTES
} from '../config/sync'
import { ApiError } from '../shared/apiError'
import { tr } from '../shared/i18n'

function keyFromToken(token: string): Buffer {
  return Buffer.from(
    hkdfSync(
      'sha256',
      Buffer.from(token, 'utf8'),
      Buffer.from(SYNC_KEY_SALT, 'utf8'),
      Buffer.from(SYNC_KEY_INFO, 'utf8'),
      SYNC_KEY_BYTES
    )
  )
}

function invalidPackage(): never {
  throw new ApiError(
    400,
    'SYNC_INVALID_PACKAGE',
    tr('cryptoService.pacoteDeSincronizacaoInvalidoOu')
  )
}

/** Comprime e cifra com AES-256-GCM e nonce novo; o token nunca entra no pacote. */
export function encrypt(json: string, token: string): string {
  const nonce = randomBytes(SYNC_NONCE_BYTES)
  const cipher = createCipheriv('aes-256-gcm', keyFromToken(token), nonce)
  // A compressão vem antes: o texto já cifrado não diminui.
  const ciphertext = Buffer.concat([cipher.update(gzipSync(json)), cipher.final()])
  const tag = cipher.getAuthTag()
  return Buffer.concat([Buffer.from([SYNC_PACKAGE_VERSION]), nonce, tag, ciphertext]).toString(
    'base64url'
  )
}

export function decrypt(packageText: string, token: string): string {
  const payload = Buffer.from(packageText, 'base64url')
  const headerLength = 1 + SYNC_NONCE_BYTES + SYNC_TAG_BYTES
  if (payload.length <= headerLength) invalidPackage()
  const version = payload[0]
  if (version !== SYNC_PACKAGE_VERSION && version !== SYNC_PLAIN_PACKAGE_VERSION) invalidPackage()
  const nonce = payload.subarray(1, 1 + SYNC_NONCE_BYTES)
  const tag = payload.subarray(1 + SYNC_NONCE_BYTES, headerLength)
  const ciphertext = payload.subarray(headerLength)
  try {
    const decipher = createDecipheriv('aes-256-gcm', keyFromToken(token), nonce)
    decipher.setAuthTag(tag)
    const clear = Buffer.concat([decipher.update(ciphertext), decipher.final()])
    return (version === SYNC_PACKAGE_VERSION ? gunzipSync(clear) : clear).toString('utf8')
  } catch {
    return invalidPackage()
  }
}
