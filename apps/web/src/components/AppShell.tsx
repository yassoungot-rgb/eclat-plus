'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { BRAND_NAME, type AuthUserDto } from '@eclat-plus/shared';
import {
  canReadCatalog,
  clearSession,
  fetchMe,
  getStoredToken,
  getStoredUser,
  logoutRequest,
} from '@/lib/api';

const NAV = [
  { href: '/home', label: 'Accueil' },
  { href: '/products', label: 'Produits' },
  { href: '/categories', label: 'Catégories' },
  { href: '/brands', label: 'Marques' },
  { href: '/stock/movements', label: 'Mouvements' },
  { href: '/stock/alerts', label: 'Alertes' },
] as const;

export function AppShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState<AuthUserDto | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      router.replace('/login');
      return;
    }
    const cached = getStoredUser();
    if (cached) setUser(cached);

    fetchMe(token)
      .then((me) => {
        if (!canReadCatalog(me)) {
          // Livreur / comptable : pas d’accès catalogue Phase 3
          setUser(me);
        } else {
          setUser(me);
        }
      })
      .catch(() => {
        clearSession();
        router.replace('/login');
      })
      .finally(() => setLoading(false));
  }, [router]);

  async function onLogout() {
    const token = getStoredToken();
    if (token) await logoutRequest(token);
    clearSession();
    router.replace('/login');
  }

  if (loading && !user) {
    return (
      <main className="flex min-h-screen items-center justify-center">
        <p className="text-[var(--brand-muted)]">Vérification de session…</p>
      </main>
    );
  }

  if (!user) return null;

  const showCatalogNav = canReadCatalog(user);

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[240px_1fr]">
      <aside className="border-b border-[rgba(44,36,32,0.08)] bg-white/55 px-4 py-5 backdrop-blur-md lg:border-b-0 lg:border-r">
        <Link href="/home" className="brand-display block text-2xl font-bold">
          {BRAND_NAME}
        </Link>
        <p className="mt-1 text-xs text-[var(--brand-muted)]">
          {user.name} · {user.roles.join(', ')}
        </p>

        {showCatalogNav ? (
          <nav className="mt-6 flex flex-wrap gap-2 lg:flex-col lg:gap-1">
            {NAV.map((item) => {
              const active =
                pathname === item.href ||
                (item.href !== '/home' && pathname.startsWith(item.href));
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`rounded-lg px-3 py-2 text-sm transition ${
                    active
                      ? 'bg-[rgba(201,123,132,0.18)] font-semibold text-[var(--brand-ink)]'
                      : 'text-[var(--brand-muted)] hover:bg-white/70'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        ) : (
          <p className="mt-6 text-sm text-[var(--brand-muted)]">
            Votre rôle n’a pas accès au catalogue Phase 3.
          </p>
        )}

        <button
          type="button"
          onClick={onLogout}
          className="mt-6 rounded-xl border border-[rgba(44,36,32,0.15)] bg-white/70 px-4 py-2 text-sm font-medium transition hover:bg-white"
        >
          Déconnexion
        </button>
      </aside>

      <main className="px-4 py-6 sm:px-8 sm:py-8">{children}</main>
    </div>
  );
}
