import { createHash } from 'node:crypto'
import { createReadStream, existsSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

// Only the distributed artifacts get checksums; win-unpacked and electron-builder logs are ignored.
// An optional argument overrides the default dist/windows directory.
const outputDirectory = process.argv[2]
  ? resolve(process.argv[2])
  : fileURLToPath(new URL('../dist/windows/', import.meta.url))
const artifactPattern = /\.(exe|zip)$/i

if (!existsSync(outputDirectory))
  throw new Error(`Pasta ${outputDirectory} não encontrada. Gere o build antes.`)

const artifacts = readdirSync(outputDirectory)
  .filter((name) => artifactPattern.test(name))
  .filter((name) => statSync(join(outputDirectory, name)).isFile())
  .sort()
if (!artifacts.length) throw new Error(`Nenhum artefato encontrado em ${outputDirectory}.`)

const lines = []
for (const name of artifacts) {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(join(outputDirectory, name))) hash.update(chunk)
  lines.push(`${hash.digest('hex')}  ${name}`)
}

writeFileSync(
  join(outputDirectory, 'SHA256SUMS.txt'),
  [
    '# SHA-256 dos artefatos do GuiL',
    `# Gerado em ${new Date().toISOString()}`,
    '',
    ...lines,
    ''
  ].join('\n'),
  'utf8'
)

console.log(`SHA256SUMS.txt gerado com ${artifacts.length} artefato(s):`)
for (const line of lines) console.log(line)
