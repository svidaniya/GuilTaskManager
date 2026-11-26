import { spawn } from 'node:child_process'
import type { ApiConfig } from '../config/api'

export async function deployMigrations(config: ApiConfig): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [config.migrationCli, 'migrate', 'deploy', '--config', config.migrationConfig],
      {
        windowsHide: true,
        env: { ...process.env, ...config.migrationEnvironment, ELECTRON_RUN_AS_NODE: '1' },
        stdio: ['ignore', 'pipe', 'pipe']
      }
    )
    let output = ''
    child.stdout.on('data', (chunk: Buffer) => {
      output += chunk.toString()
    })
    child.stderr.on('data', (chunk: Buffer) => {
      output += chunk.toString()
    })
    child.once('error', reject)
    child.once('close', (code) => {
      if (code === 0) resolve()
      else reject(new Error(`Não foi possível aplicar as migrations da API: ${output}`))
    })
  })
}
