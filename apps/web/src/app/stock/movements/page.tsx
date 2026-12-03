'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import {
  apiFetch,
  getStoredToken,
  type StockMovement,
} from '@/lib/api';

export default function MovementsPage() {
  const [items, setItems] = useState<StockMovement[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) return;
    apiFetch<StockMovement[]>('/stock/movements?limit=100', { token })
      .then(setItems)
      .catch((e) => setError(e instanceof Error ? e.message : 'Erreur'));
  }, []);

  return (
    <AppShell>
      <h1 className="mb-2 text-2xl font-semibold">Mouvements de stock</h1>
      <p className="mb-6 text-sm text-[var(--brand-muted)]">
        Historique append-only (IN, OUT, ADJUSTMENT, …)
      </p>
      {error && <p className="mb-3 text-sm text-red-700">{error}</p>}

      <div className="overflow-x-auto rounded-2xl border border-[rgba(184,148,63,0.2)] bg-white/70">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b border-[rgba(44,36,32,0.08)] text-[var(--brand-muted)]">
            <tr>
              <th className="px-4 py-3 font-medium">Date</th>
              <th className="px-4 py-3 font-medium">Produit</th>
              <th className="px-4 py-3 font-medium">Type</th>
              <th className="px-4 py-3 font-medium">Qté</th>
              <th className="px-4 py-3 font-medium">Avant → Après</th>
              <th className="px-4 py-3 font-medium">Note</th>
            </tr>
          </thead>
          <tbody>
            {items.map((m) => (
              <tr
                key={m.id}
                className="border-b border-[rgba(44,36,32,0.05)] last:border-0"
              >
                <td className="px-4 py-3 text-xs">
                  {new Date(m.createdAt).toLocaleString('fr-FR')}
                </td>
                <td className="px-4 py-3">
                  {m.product ? (
                    <Link
                      href={`/products/${m.product.id}`}
                      className="hover:underline"
                    >
                      {m.product.name}
                      <div className="font-mono text-xs text-[var(--brand-muted)]">
                        {m.product.sku}
                      </div>
                    </Link>
                  ) : (
                    m.productId
                  )}
                </td>
                <td className="px-4 py-3 font-medium">{m.type}</td>
                <td className="px-4 py-3">{m.quantity}</td>
                <td className="px-4 py-3">
                  {m.previousOnHand} → {m.newOnHand}
                </td>
                <td className="px-4 py-3 text-[var(--brand-muted)]">
                  {m.note || '—'}
                </td>
              </tr>
            ))}
            {items.length === 0 && (
              <tr>
                <td
                  colSpan={6}
                  className="px-4 py-8 text-center text-[var(--brand-muted)]"
                >
                  Aucun mouvement
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </AppShell>
  );
}
