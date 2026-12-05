import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { api, getToken, setToken } from './api'
import {
  canAccessWith,
  defaultRouteForWith,
  type AppRoute,
  type AuthUser,
  type ManagedUser,
  type UserRole,
} from './roles'

interface AuthStore {
  user: AuthUser | null
  users: ManagedUser[]
  roleAccess: Record<string, string[]>
  loading: boolean
  login: (username: string, password: string) => Promise<{ ok: true } | { ok: false; error: string }>
  logout: () => Promise<void>
  refresh: () => Promise<void>
  canAccess: (path: string) => boolean
  homePath: AppRoute
  addUser: (input: Omit<ManagedUser, 'id' | 'createdAt' | 'updatedAt'> & { password: string }) => Promise<{ ok: true } | { ok: false; error: string }>
  updateUser: (id: string, patch: Partial<ManagedUser & { password?: string }>) => Promise<{ ok: true } | { ok: false; error: string }>
  deleteUser: (id: string) => Promise<{ ok: true } | { ok: false; error: string }>
  setRoleModuleAccess: (role: UserRole, route: AppRoute, enabled: boolean) => Promise<void>
  applyRoleAccessMode: (role: UserRole) => Promise<{ ok: true } | { ok: false; error: string }>
}

const Ctx = createContext<AuthStore | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [users, setUsers] = useState<ManagedUser[]>([])
  const [roleAccess, setRoleAccess] = useState<Record<string, string[]>>({})
  const [loading, setLoading] = useState(true)

  const refresh = useCallback(async () => {
    if (!getToken()) {
      setUser(null)
      setLoading(false)
      return
    }
    try {
      const me = await api<{ user: AuthUser; roleAccess: Record<string, string[]> }>('/api/auth/me')
      setUser(me.user)
      setRoleAccess(me.roleAccess)
      if (me.user.role === 'admin' || me.user.role === 'superadmin') {
        const u = await api<{ users: ManagedUser[]; roleAccess: Record<string, string[]> }>(
          '/api/users',
        )
        setUsers(u.users)
        setRoleAccess(u.roleAccess)
      }
    } catch {
      setToken(null)
      setUser(null)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const login = useCallback(async (username: string, password: string) => {
    try {
      const res = await api<{ token: string; user: AuthUser }>('/api/auth/login', {
        method: 'POST',
        json: { username, password },
      })
      setToken(res.token)
      setUser(res.user)
      await refresh()
      return { ok: true as const }
    } catch (e) {
      return { ok: false as const, error: e instanceof Error ? e.message : 'Erreur de connexion.' }
    }
  }, [refresh])

  const logout = useCallback(async () => {
    try {
      await api('/api/auth/logout', { method: 'POST' })
    } catch {
      /* ignore */
    }
    setToken(null)
    setUser(null)
  }, [])

  const value = useMemo<AuthStore>(
    () => ({
      user,
      users,
      roleAccess,
      loading,
      login,
      logout,
      refresh,
      canAccess: (path) => (user ? canAccessWith(roleAccess, user.role, path) : false),
      homePath: user ? defaultRouteForWith(roleAccess, user.role) : '/connexion' as AppRoute,
      addUser: async (input) => {
        try {
          await api('/api/users', { method: 'POST', json: input })
          await refresh()
          return { ok: true as const }
        } catch (e) {
          return { ok: false as const, error: e instanceof Error ? e.message : 'Erreur.' }
        }
      },
      updateUser: async (id, patch) => {
        try {
          await api(`/api/users/${id}`, { method: 'PATCH', json: patch })
          await refresh()
          return { ok: true as const }
        } catch (e) {
          return { ok: false as const, error: e instanceof Error ? e.message : 'Erreur.' }
        }
      },
      deleteUser: async (id) => {
        try {
          await api(`/api/users/${id}`, { method: 'DELETE' })
          await refresh()
          return { ok: true as const }
        } catch (e) {
          return { ok: false as const, error: e instanceof Error ? e.message : 'Erreur.' }
        }
      },
      setRoleModuleAccess: async (role, route, enabled) => {
        const res = await api<{ roleAccess: Record<string, string[]> }>('/api/role-access', {
          method: 'PUT',
          json: { role, route, enabled },
        })
        setRoleAccess(res.roleAccess)
      },
      applyRoleAccessMode: async (role) => {
        try {
          const res = await api<{ roleAccess: Record<string, string[]> }>('/api/role-access/apply-mode', {
            method: 'POST',
            json: { role },
          })
          setRoleAccess(res.roleAccess)
          return { ok: true as const }
        } catch (e) {
          return { ok: false as const, error: e instanceof Error ? e.message : 'Erreur.' }
        }
      },
    }),
    [user, users, roleAccess, loading, login, logout, refresh],
  )

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useAuth() {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useAuth hors AuthProvider')
  return ctx
}
