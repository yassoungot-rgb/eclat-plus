import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  fetchMe,
  loginRequest,
  logoutRequest,
  type GestUser,
} from './api';
import { canAccessWith } from './roles';
import { sessionDelete, sessionGet, sessionSet } from './session-store';

const TOKEN_KEY = 'eclat_plus_token';
const USER_KEY = 'eclat_plus_user';

type AuthContextValue = {
  ready: boolean;
  token: string | null;
  user: GestUser | null;
  roleAccess: Record<string, string[]>;
  login: (username: string, password: string) => Promise<GestUser>;
  logout: () => Promise<void>;
  refreshMe: () => Promise<void>;
  canAccess: (path: string) => boolean;
};

const AuthContext = createContext<AuthContextValue | null>(null);

async function saveSession(token: string, user: GestUser) {
  await sessionSet(TOKEN_KEY, token);
  await sessionSet(USER_KEY, JSON.stringify(user));
}

async function clearStoredSession() {
  await sessionDelete(TOKEN_KEY);
  await sessionDelete(USER_KEY);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<GestUser | null>(null);
  const [roleAccess, setRoleAccess] = useState<Record<string, string[]>>({});

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const storedToken = await sessionGet(TOKEN_KEY);
        const rawUser = await sessionGet(USER_KEY);
        if (!storedToken) {
          if (!cancelled) setReady(true);
          return;
        }
        if (rawUser) {
          try {
            const cached = JSON.parse(rawUser) as GestUser;
            if (!cancelled) {
              setToken(storedToken);
              setUser(cached);
            }
          } catch {
            /* ignore */
          }
        }
        try {
          const me = await fetchMe(storedToken);
          if (!cancelled) {
            setToken(storedToken);
            setUser(me.user);
            setRoleAccess(me.roleAccess || {});
            await saveSession(storedToken, me.user);
          }
        } catch {
          await clearStoredSession();
          if (!cancelled) {
            setToken(null);
            setUser(null);
            setRoleAccess({});
          }
        }
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback(async (username: string, password: string) => {
    const res = await loginRequest(username.trim(), password);
    await saveSession(res.token, res.user);
    setToken(res.token);
    setUser(res.user);
    try {
      const me = await fetchMe(res.token);
      setRoleAccess(me.roleAccess || {});
      setUser(me.user);
      await saveSession(res.token, me.user);
      return me.user;
    } catch {
      setRoleAccess({});
      return res.user;
    }
  }, []);

  const logout = useCallback(async () => {
    if (token) await logoutRequest(token);
    await clearStoredSession();
    setToken(null);
    setUser(null);
    setRoleAccess({});
  }, [token]);

  const refreshMe = useCallback(async () => {
    if (!token) return;
    const me = await fetchMe(token);
    setUser(me.user);
    setRoleAccess(me.roleAccess || {});
    await saveSession(token, me.user);
  }, [token]);

  const canAccess = useCallback(
    (path: string) =>
      user ? canAccessWith(roleAccess, user.role, path) : false,
    [user, roleAccess],
  );

  const value = useMemo(
    () => ({
      ready,
      token,
      user,
      roleAccess,
      login,
      logout,
      refreshMe,
      canAccess,
    }),
    [ready, token, user, roleAccess, login, logout, refreshMe, canAccess],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth hors AuthProvider');
  return ctx;
}
