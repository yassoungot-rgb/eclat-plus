'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import {
  apiFetch,
  getStoredToken,
  type StockAlerts,
} from '@/lib/api';

export default function AlertsPage() {
  const [data, setData] = useState<StockAlerts | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) return;
    apiFetch<StockAlerts>('/stock/alerts', { token })
      .then(setData)
      .catch((e) => setError(e instanceof Error ? e.message : 'Erreur'));
  }, []);

  return (
    <AppShell>
      <h1 className="mb-2 text-2xl font-semibold">Alertes stock</h1>
      <p className="mb-6 text-sm text-[var(--brand-muted)]">
        Ruptures et produits sous seuil (disponible ≤ seuil)
      </p>
      {error && <p className="mb-3 text-sm text-red-700">{error}</p>}

      {data && (
        <div className="mb-4 text-sm text-[var(--brand-muted)]">
          {data.counts.outOfStock} rupture(s) · {data.counts.lowStock} sous
          seuil
        </div>
      )}

      <section className="mb-8">
        <h2 className="mb-3 text-lg font-semibold text-red-800">Ruptures</h2>
        <AlertList products={data?.outOfStock || []} empty="Aucune rupture" />
      </section>

      <section>
        <h2 className="mb-3 text-lg font-semibold text-amber-800">
          Sous seuil
        </h2>
        <AlertList products={data?.lowStock || []} empty="Aucune alerte seuil" />
      </section>
    </AppShell>
  );
}

function AlertList({
  products,
  empty,
}: {
  products: StockAlerts['lowStock'];
  empty: string;
}) {
  if (products.length === 0) {
    return (
      <p className="rounded-2xl border border-[rgba(44,36,32,0.08)] bg-white/60 px-4 py-6 text-sm text-[var(--brand-muted)]">
        {empty}
      </p>
    );
  }

  return (
    <ul className="divide-y divide-[rgba(44,36,32,0.08)] rounded-2xl border border-[rgba(184,148,63,0.2)] bg-white/70">
      {products.map((p) => (
        <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
          <div>
            <Link href={`/products/${p.id}`} className="font-medium hover:underline">
              {p.name}
            </Link>
            <div className="text-xs text-[var(--brand-muted)]">
              {p.sku} · dispo {p.quantityAvailable} (seuil {p.lowStockThreshold})
            </div>
          </div>
          <span className="text-xs">
            {p.isOutOfStock ? 'Rupture' : 'Sous seuil'}
          </span>
        </li>
      ))}
    </ul>
  );
}
