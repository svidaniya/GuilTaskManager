export const WORKSPACE_MUSIC_PREVIEW_EVENT = 'guil:workspace-music-preview'
export type WorkspaceMusicPreview = number | 'listen' | null

export function previewWorkspaceMusic(preview: WorkspaceMusicPreview): void {
  window.dispatchEvent(
    new CustomEvent<WorkspaceMusicPreview>(WORKSPACE_MUSIC_PREVIEW_EVENT, { detail: preview })
  )
}
