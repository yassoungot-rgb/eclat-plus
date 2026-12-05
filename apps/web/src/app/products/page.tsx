'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { formatFcfa } from '@eclat-plus/shared';
import { AppShell } from '@/components/AppShell';
import {
  apiFetch,
  canManageCatalog,
  getStoredToken,
  getStoredUser,
  type Product,
} from '@/lib/api';

export default function ProductsPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [q, setQ] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const canWrite = canManageCatalog(getStoredUser());

  async function load(search = q) {
    const token = getStoredToken();
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const query = search ? `?q=${encodeURIComponent(search)}` : '';
      const data = await apiFetch<Product[]>(`/products${query}`, { token });
      setProducts(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <AppShell>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Produits</h1>
          <p className="mt-1 text-sm text-[var(--brand-muted)]">
            Catalogue boutique — stocks disponibles
          </p>
        </div>
        {canWrite && (
          <Link
            href="/products/new"
            className="rounded-xl bg-[var(--brand-rose-deep)] px-4 py-2 text-sm font-medium text-white"
          >
            Nouveau produit
          </Link>
        )}
      </div>

      <form
        className="mb-4 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void load(q);
        }}
      >
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Rechercher nom ou SKU…"
          className="w-full max-w-md rounded-xl border border-[rgba(44,36,32,0.12)] bg-white/80 px-3 py-2 text-sm"
        />
        <button
          type="submit"
          className="rounded-xl border border-[rgba(44,36,32,0.15)] bg-white px-4 py-2 text-sm"
        >
          Filtrer
        </button>
      </form>

      {error && <p className="mb-3 text-sm text-red-700">{error}</p>}
      {loading ? (
        <p className="text-sm text-[var(--brand-muted)]">Chargement…</p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[rgba(184,148,63,0.2)] bg-white/70">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-[rgba(44,36,32,0.08)] text-[var(--brand-muted)]">
              <tr>
                <th className="px-4 py-3 font-medium">SKU</th>
                <th className="px-4 py-3 font-medium">Nom</th>
                <th className="px-4 py-3 font-medium">Prix</th>
                <th className="px-4 py-3 font-medium">Dispo</th>
                <th className="px-4 py-3 font-medium">Statut</th>
              </tr>
            </thead>
            <tbody>
              {products.map((p) => (
                <tr
                  key={p.id}
                  className="border-b border-[rgba(44,36,32,0.05)] last:border-0"
                >
                  <td className="px-4 py-3 font-mono text-xs">{p.sku}</td>
                  <td className="px-4 py-3">
                    <Link
                      href={`/products/${p.id}`}
                      className="font-medium underline-offset-2 hover:underline"
                    >
                      {p.name}
                    </Link>
                    <div className="text-xs text-[var(--brand-muted)]">
                      {p.brand?.name || '—'} · {p.category?.name || '—'}
                    </div>
                  </td>
                  <td className="px-4 py-3">{formatFcfa(p.salePrice)}</td>
                  <td className="px-4 py-3">
                    {p.quantityAvailable}
                    <span className="text-xs text-[var(--brand-muted)]">
                      {' '}
                      / {p.quantityOnHand} phys.
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {p.isOutOfStock ? (
                      <span className="text-red-700">Rupture</span>
                    ) : p.isLowStock ? (
                      <span className="text-amber-700">Sous seuil</span>
                    ) : p.isActive ? (
                      <span className="text-emerald-800">OK</span>
                    ) : (
                      <span className="text-[var(--brand-muted)]">Inactif</span>
                    )}
                  </td>
                </tr>
              ))}
              {products.length === 0 && (
                <tr>
                  <td
                    colSpan={5}
                    className="px-4 py-8 text-center text-[var(--brand-muted)]"
                  >
                    Aucun produit
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </AppShell>
  );
}
