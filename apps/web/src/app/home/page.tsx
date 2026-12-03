'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { BRAND_NAME, type AuthUserDto } from '@eclat-plus/shared';
import { AppShell } from '@/components/AppShell';
import {
  apiFetch,
  canReadCatalog,
  getStoredToken,
  getStoredUser,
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
          Catalogue et stocks — Phase 3
        </p>
      </header>

      {user && (
        <section className="animate-[rise_0.45s_ease] rounded-2xl border border-[rgba(184,148,63,0.25)] bg-white/75 p-6 backdrop-blur-md">
          <h2 className="text-xl font-semibold">Bonjour {user.name}</h2>
          <p className="mt-2 text-sm text-[var(--brand-muted)]">
            Rôles : {user.roles.join(', ')}
          </p>

          {canReadCatalog(user) ? (
            <>
              <div className="mt-6 flex flex-wrap gap-3 text-sm">
                <Link
                  href="/products"
                  className="rounded-xl bg-[var(--brand-rose-deep)] px-4 py-2 font-medium text-white transition hover:opacity-90"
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
                <Link
                  href="/stock/movements"
                  className="rounded-xl border border-[rgba(44,36,32,0.15)] bg-white/80 px-4 py-2 font-medium"
                >
                  Mouvements
                </Link>
              </div>
              {alerts && (
                <p className="mt-4 text-sm text-[var(--brand-muted)]">
                  {alerts.counts.outOfStock} rupture(s) ·{' '}
                  {alerts.counts.lowStock} sous seuil
                </p>
              )}
            </>
          ) : (
            <p className="mt-4 text-sm text-[var(--brand-muted)]">
              Aucun module catalogue n’est exposé pour votre rôle.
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
