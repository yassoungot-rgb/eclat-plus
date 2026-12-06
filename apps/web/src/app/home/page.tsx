'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { BRAND_NAME, type AuthUserDto } from '@eclat-plus/shared';
import { AppShell } from '@/components/AppShell';
import {
  apiFetch,
  canManageDeliveries,
  canReadCatalog,
  canReadCustomers,
  canReadDashboard,
  canReadFinance,
  canReadOrders,
  canReadPurchases,
  canReadReports,
  canReadSuppliers,
  getStoredToken,
  getStoredUser,
  isCourier,
  type StockAlerts,
} from '@/lib/api';

export default function HomePage() {
  const [user, setUser] = useState<AuthUserDto | null>(null);
  const [alerts, setAlerts] = useState<StockAlerts | null>(null);

  useEffect(() => {
    setUser(getStoredUser());
    const token = getStoredToken();
    if (!token) return;
    const cached = getStoredUser();
    if (cached && canReadCatalog(cached)) {
      apiFetch<StockAlerts>('/stock/alerts', { token })
        .then(setAlerts)
        .catch(() => undefined);
    }
  }, []);

  return (
    <AppShell>
      <header className="mb-8">
        <h1 className="brand-display text-3xl font-bold sm:text-4xl">
          {BRAND_NAME}
        </h1>
        <p className="mt-2 text-[var(--brand-muted)]">
          Catalogue, stocks, livraisons, finances, fournisseurs et achats
        </p>
      </header>

      {user && (
        <section className="animate-[rise_0.45s_ease] rounded-2xl border border-[rgba(184,148,63,0.25)] bg-white/75 p-6 backdrop-blur-md">
          <h2 className="text-xl font-semibold">Bonjour {user.name}</h2>
          <p className="mt-2 text-sm text-[var(--brand-muted)]">
            Rôles : {user.roles.join(', ')}
          </p>

          <div className="mt-6 flex flex-wrap gap-3 text-sm">
            {canReadDashboard(user) && (
              <Link
                href="/dashboard"
                className="rounded-xl bg-[var(--brand-rose-deep)] px-4 py-2 font-medium text-white transition hover:opacity-90"
              >
                Tableau de bord
              </Link>
            )}
            {canReadFinance(user) && (
              <Link
                href="/finance"
                className="rounded-xl border border-[rgba(44,36,32,0.15)] bg-white/80 px-4 py-2 font-medium"
              >
                Caisse
              </Link>
            )}
            {canReadReports(user) && (
              <Link
                href="/reports"
                className="rounded-xl border border-[rgba(184,148,63,0.35)] bg-[rgba(184,148,63,0.12)] px-4 py-2 font-medium"
              >
                Rapports
              </Link>
            )}
            {canReadCatalog(user) && (
              <>
                <Link
                  href="/products"
                  className="rounded-xl border border-[rgba(44,36,32,0.15)] bg-white/80 px-4 py-2 font-medium"
                >
                  Produits
                </Link>
                <Link
                  href="/stock/alerts"
                  className="rounded-xl border border-[rgba(44,36,32,0.15)] bg-white/80 px-4 py-2 font-medium"
                >
                  Alertes stock
                  {alerts
                    ? ` (${alerts.counts.lowStock + alerts.counts.outOfStock})`
                    : ''}
                </Link>
              </>
            )}
            {canReadCustomers(user) && (
              <Link
                href="/customers"
                className="rounded-xl border border-[rgba(44,36,32,0.15)] bg-white/80 px-4 py-2 font-medium"
              >
                Clients
              </Link>
            )}
            {canReadSuppliers(user) && (
              <Link
                href="/suppliers"
                className="rounded-xl border border-[rgba(44,36,32,0.15)] bg-white/80 px-4 py-2 font-medium"
              >
                Fournisseurs
              </Link>
            )}
            {canReadPurchases(user) && (
              <Link
                href="/purchases"
                className="rounded-xl border border-[rgba(44,36,32,0.15)] bg-white/80 px-4 py-2 font-medium"
              >
                Achats
              </Link>
            )}
            {canReadOrders(user) && (
              <Link
                href="/orders"
                className="rounded-xl border border-[rgba(44,36,32,0.15)] bg-white/80 px-4 py-2 font-medium"
              >
                Commandes
              </Link>
            )}
            {canManageDeliveries(user) && (
              <Link
                href="/deliveries"
                className="rounded-xl border border-[rgba(44,36,32,0.15)] bg-white/80 px-4 py-2 font-medium"
              >
                Livraisons
              </Link>
            )}
            {isCourier(user) && (
              <Link
                href="/courier"
                className="rounded-xl bg-[var(--brand-rose-deep)] px-4 py-2 font-medium text-white"
              >
                Mes courses
              </Link>
            )}
          </div>
          {alerts && canReadCatalog(user) && (
            <p className="mt-4 text-sm text-[var(--brand-muted)]">
              {alerts.counts.outOfStock} rupture(s) ·{' '}
              {alerts.counts.lowStock} sous seuil
            </p>
          )}
        </section>
      )}

      <style jsx>{`
        @keyframes rise {
          from {
            opacity: 0;
            transform: translateY(8px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
      `}</style>
    </AppShell>
  );
}
