'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { BRAND_NAME, type AuthUserDto } from '@eclat-plus/shared';
import {
  canManageDeliveries,
  canManageUsers,
  canReadAudit,
  canReadCatalog,
  canReadCustomers,
  canReadDashboard,
  canReadFinance,
  canReadOrders,
  canReadPurchases,
  canReadReports,
  canReadSuppliers,
  canReadUsers,
  canViewDeliveryReports,
  clearSession,
  fetchMe,
  getStoredToken,
  getStoredUser,
  isCourier,
  logoutRequest,
} from '@/lib/api';

type NavItem = { href: string; label: string; show: (u: AuthUserDto) => boolean };

const NAV: NavItem[] = [
  { href: '/home', label: 'Accueil', show: () => true },
  { href: '/dashboard', label: 'Tableau de bord', show: canReadDashboard },
  { href: '/products', label: 'Produits', show: canReadCatalog },
  { href: '/categories', label: 'Catégories', show: canReadCatalog },
  { href: '/brands', label: 'Marques', show: canReadCatalog },
  { href: '/stock/movements', label: 'Mouvements', show: canReadCatalog },
  { href: '/stock/alerts', label: 'Alertes', show: canReadCatalog },
  { href: '/customers', label: 'Clients', show: canReadCustomers },
  { href: '/suppliers', label: 'Fournisseurs', show: canReadSuppliers },
  { href: '/purchases', label: 'Achats', show: canReadPurchases },
  { href: '/orders', label: 'Commandes', show: canReadOrders },
  {
    href: '/deliveries',
    label: 'Livraisons',
    show: (u) => canManageDeliveries(u) || canViewDeliveryReports(u),
  },
  { href: '/finance', label: 'Caisse', show: canReadFinance },
  { href: '/finance/payments', label: 'Encaissements', show: canReadFinance },
  { href: '/finance/expenses', label: 'Dépenses', show: canReadFinance },
  { href: '/finance/closings', label: 'Clôtures', show: canReadFinance },
  { href: '/reports', label: 'Rapports', show: canReadReports },
  {
    href: '/users',
    label: 'Utilisateurs',
    show: (u) => canReadUsers(u) || canManageUsers(u),
  },
  { href: '/audit', label: 'Audit', show: canReadAudit },
  { href: '/courier', label: 'Mes courses', show: isCourier },
];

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
      .then((me) => setUser(me))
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

  const items = NAV.filter((item) => item.show(user));

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[240px_1fr]">
      <aside className="border-b border-[rgba(44,36,32,0.08)] bg-white/55 px-4 py-5 backdrop-blur-md lg:border-b-0 lg:border-r">
        <Link href="/home" className="brand-display block text-2xl font-bold">
          {BRAND_NAME}
        </Link>
        <p className="mt-1 text-xs text-[var(--brand-muted)]">
          {user.name} · {user.roles.join(', ')}
        </p>

        {items.length > 0 ? (
          <nav className="mt-6 flex flex-wrap gap-2 lg:flex-col lg:gap-1">
            {items.map((item) => {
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
            Aucun module accessible pour votre rôle.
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
