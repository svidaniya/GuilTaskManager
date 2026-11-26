import { join } from 'node:path'

export function workspaceMusicDirectory(userDataPath: string): string {
  return join(userDataPath, 'data', 'workspace-music')
}

export function workspaceBackgroundDirectory(userDataPath: string): string {
  return join(userDataPath, 'data', 'workspace-backgrounds')
}
