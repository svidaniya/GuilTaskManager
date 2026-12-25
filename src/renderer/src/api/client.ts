import { tr } from '../../../shared/i18n'
let selectedProfileId: string | null = null
export function setProfileContext(id: string | null): void {
  selectedProfileId = id
}
export function profileContext(): string | null {
  return selectedProfileId
}
export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string
  ) {
    super(message)
    this.name = 'HttpError'
  }
}

let baseUrl: Promise<string> | undefined

// All renderer HTTP calls go through this module. Electron supplies the runtime URL.
export async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  if (!path.startsWith('/') || path.startsWith('//')) {
    throw new Error(tr('client.informeUmCaminhoRelativoA'))
  }
  baseUrl ??= window.api.getApiBaseUrl().catch((error) => {
    baseUrl = undefined
    throw error
  })
  const profile = selectedProfileId
  const headers = new Headers(options.headers)
  if (profile) headers.set('X-Profile-Id', profile)
  if (options.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
  const response = await fetch(`${await baseUrl}${path}`, { ...options, headers })
  if (profile !== selectedProfileId)
    throw new HttpError(409, 'PROFILE_CHANGED', tr('client.oPerfilFoiAlteradoDurante'))
  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as {
      error?: { code: string; message: string }
    } | null
    throw new HttpError(
      response.status,
      payload?.error?.code ?? 'HTTP_ERROR',
      payload?.error?.message ?? tr('client.falhaNaApiLocalHttp', { status: response.status })
    )
  }
  if (response.status === 204) return undefined as T
  return response.json() as Promise<T>
}
