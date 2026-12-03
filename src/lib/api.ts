const API_URL = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') || ''

function url(path: string) {
  return `${API_URL}${path}`
}

export function getToken() {
  return localStorage.getItem('eclat-plus-token') || ''
}

export function setToken(token: string | null) {
  if (!token) localStorage.removeItem('eclat-plus-token')
  else localStorage.setItem('eclat-plus-token', token)
}

export async function api<T>(
  path: string,
  options: RequestInit & { json?: unknown } = {},
): Promise<T> {
  const headers = new Headers(options.headers || {})
  const token = getToken()
  if (token) headers.set('Authorization', `Bearer ${token}`)
  if (options.json !== undefined) {
    headers.set('Content-Type', 'application/json')
  }
  const res = await fetch(url(path), {
    ...options,
    headers,
    body: options.json !== undefined ? JSON.stringify(options.json) : options.body,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Erreur ${res.status}`)
  }
  return data as T
}

export { API_URL }
