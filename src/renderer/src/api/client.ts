let baseUrl: Promise<string> | undefined

// All renderer HTTP calls go through this module. Electron supplies the runtime URL.
export async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  if (!path.startsWith('/') || path.startsWith('//')) {
    throw new Error('Informe um caminho relativo à API local.')
  }
  baseUrl ??= window.api.getApiBaseUrl().catch((error) => {
    baseUrl = undefined
    throw error
  })
  const headers = new Headers(options.headers)
  if (options.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
  const response = await fetch(`${await baseUrl}${path}`, { ...options, headers })
  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as { error?: string } | null
    throw new Error(payload?.error ?? `Falha na API local (HTTP ${response.status}).`)
  }
  if (response.status === 204) return undefined as T
  return response.json() as Promise<T>
}
