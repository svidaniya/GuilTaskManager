import { appendFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

// Semver without build metadata: X.Y.Z or X.Y.Z-prerelease (for example 1.4.0-beta.1).
const versionPattern = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/

const root = fileURLToPath(new URL('..', import.meta.url))
const tag = process.argv[2] ?? process.env.GITHUB_REF_NAME
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))

function fail(message) {
  console.error(`Release bloqueado: ${message}`)
  process.exit(1)
}

if (!tag) fail('tag não informada. Uso: node scripts/validate-release.mjs v1.3.1')
if (!versionPattern.test(version))
  fail(`a versão "${version}" do package.json não segue semver (use X.Y.Z ou X.Y.Z-beta.1).`)

const expectedTag = `v${version}`
if (tag !== expectedTag)
  fail(`a tag "${tag}" não corresponde à versão do package.json. Esperado: "${expectedTag}".`)

const prerelease = version.includes('-')

if (process.env.GITHUB_OUTPUT) {
  appendFileSync(
    process.env.GITHUB_OUTPUT,
    `version=${version}\ntag=${tag}\nprerelease=${prerelease}\n`,
    'utf8'
  )
}

console.log(`Versão validada: ${version} (tag ${tag}${prerelease ? ', pré-release' : ''}).`)
