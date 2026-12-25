// Timeouts da API externa e formato do pacote criptografado.
export const SYNC_REQUEST_TIMEOUT_MS = 30_000
export const SYNC_STATUS_TIMEOUT_MS = 6_000
// `/help` e `/about` quase não mudam; reaproveitá-los poupa o limite de requisições.
export const SYNC_SERVER_INFO_CACHE_MS = 5 * 60_000

// Primeiro byte do pacote: a versão 2 comprime o JSON com gzip antes de criptografar.
export const SYNC_PACKAGE_VERSION = 2
// Pacotes antigos, sem compressão, continuam sendo lidos.
export const SYNC_PLAIN_PACKAGE_VERSION = 1
export const SYNC_NONCE_BYTES = 12
export const SYNC_TAG_BYTES = 16
export const SYNC_KEY_BYTES = 32
export const SYNC_KEY_SALT = 'guilsync-aes-256-gcm'
export const SYNC_KEY_INFO = 'guilsync-profile-json-v1'
