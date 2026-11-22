export interface Profile {
  id: string
  name: string
  avatar: string | null
  legacy?: boolean
}

export interface BackupPreview {
  token: string
  appVersion: string | null
  versionMismatch: boolean
  skippedRecords: number
  tasks: number
  tags: number
  statuses: number
  sessions: number
  templates: number
  exportedAt: string
}
