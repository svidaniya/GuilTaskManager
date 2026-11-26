export const WORKSPACE_AUDIO_MIME_TYPES: Readonly<Record<string, string>> = {
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  flac: 'audio/flac'
}

export const WORKSPACE_BACKGROUND_MIME_TYPES: Readonly<Record<string, string>> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp'
}

export const WORKSPACE_AUDIO_EXTENSIONS = Object.keys(WORKSPACE_AUDIO_MIME_TYPES)
export const WORKSPACE_BACKGROUND_EXTENSIONS = Object.keys(WORKSPACE_BACKGROUND_MIME_TYPES)
export const WORKSPACE_BACKGROUND_IMAGE_TYPES = Object.values(WORKSPACE_BACKGROUND_MIME_TYPES)

const musicFilename = `[0-9a-f-]{36}\\.(${WORKSPACE_AUDIO_EXTENSIONS.join('|')})`
const backgroundFilename = `[0-9a-f-]{36}\\.(${WORKSPACE_BACKGROUND_EXTENSIONS.join('|')})`

export const WORKSPACE_MUSIC_FILENAME_PATTERN = new RegExp(`^${musicFilename}$`, 'i')
export const WORKSPACE_BACKGROUND_FILENAME_PATTERN = new RegExp(`^${backgroundFilename}$`, 'i')
export const WORKSPACE_MUSIC_URL_PATTERN = new RegExp(
  `^guil-music://workspace/${musicFilename}$`,
  'i'
)
export const WORKSPACE_BACKGROUND_URL_PATTERN = new RegExp(
  `^guil-background://workspace/${backgroundFilename}$`,
  'i'
)
export const WORKSPACE_BACKGROUND_DATA_URL_PATTERN = new RegExp(
  `^data:(${WORKSPACE_BACKGROUND_IMAGE_TYPES.join('|')});base64,([a-z\\d+/]+=*)$`,
  'i'
)

export const MAX_WORKSPACE_AUDIO_SIZE_MB = 100
export const MAX_WORKSPACE_AUDIO_SIZE_BYTES = MAX_WORKSPACE_AUDIO_SIZE_MB * 1024 * 1024
