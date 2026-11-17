export const DEFAULT_AI_MODEL = 'gpt-4.1-mini'
export interface AISettings {
  enabled: boolean
  configured: boolean
  model: string
  secureStorageAvailable: boolean
}
export interface AISettingsInput {
  model: string
  apiKey?: string
}
export interface AITaskReceipt {
  id: string
  title: string
  startAt: string | null
  dueAt: string | null
  status?: string
  changedFields?: string[]
}
export interface AIMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  createdTasks?: AITaskReceipt[]
  updatedTasks?: AITaskReceipt[]
  error?: boolean
}
export interface AIChatState {
  messages: AIMessage[]
  busy: boolean
}
