import { Capacitor } from '@capacitor/core'

const API_URL = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') || ''

function url(path: string) {
  return `${API_URL}${path}`
}

/** Native app: localStorage (backup disabled). Browser: sessionStorage. */
function tokenStore(): Storage {
  return Capacitor.isNativePlatform() ? localStorage : sessionStorage
}

export function getToken() {
  return tokenStore().getItem('eclat-plus-token') || ''
}

export function setToken(token: string | null) {
  const store = tokenStore()
  if (!token) store.removeItem('eclat-plus-token')
  else store.setItem('eclat-plus-token', token)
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
