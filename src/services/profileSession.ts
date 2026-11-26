import { ApiError } from '../shared/apiError'

let pending: Promise<unknown> = Promise.resolve()
let activeId: string | null = null

// One active client: requests and the scheduler finish before another profile can open.
export function exclusive<T>(operation: () => Promise<T>): Promise<T> {
  const result = pending.then(operation)
  pending = result.catch(() => undefined)
  return result
}
export function activeProfileId(): string | null {
  return activeId
}
export function selectProfile(id: string | null): void {
  activeId = id
}
export function requireProfileContext(id: string | undefined): void {
  if (!id || id !== activeId)
    throw new ApiError(409, 'PROFILE_CHANGED', 'Selecione o perfil novamente para continuar.')
}
