function isNativePlatform(): boolean {
  if (typeof window === 'undefined') return false
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor
  return Boolean(cap?.isNativePlatform?.())
}

function apiBase(): string {
  const fromNext = (typeof process !== 'undefined' && process.env.NEXT_PUBLIC_API_URL) || ''
  let fromVite = ''
  try {
    // Vite builds only
    fromVite = String((import.meta as ImportMeta & { env?: { VITE_API_URL?: string } }).env?.VITE_API_URL || '')
  } catch {
    fromVite = ''
  }
  return (fromNext || fromVite).replace(/\/$/, '')
}

function url(path: string) {
  return `${apiBase()}${path}`
}

/** Native app: localStorage (backup disabled). Browser: sessionStorage. */
function tokenStore(): Storage {
  if (typeof window === 'undefined') {
    return {
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {},
      clear: () => {},
      key: () => null,
      length: 0,
    }
  }
  return isNativePlatform() ? localStorage : sessionStorage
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
  let body = options.body
  if (options.json !== undefined) {
    headers.set('Content-Type', 'application/json')
    body = JSON.stringify(options.json)
  }
  const res = await fetch(url(path), { ...options, headers, body })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Erreur ${res.status}`)
  }
  return data as T
}
