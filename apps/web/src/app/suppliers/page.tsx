'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { formatFcfa } from '@eclat-plus/shared';
import { AppShell } from '@/components/AppShell';
import {
  apiFetch,
  canWriteSuppliers,
  getStoredToken,
  getStoredUser,
  type Supplier,
} from '@/lib/api';

export default function SuppliersPage() {
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [q, setQ] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const canWrite = canWriteSuppliers(getStoredUser());

  async function load() {
    const token = getStoredToken();
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      const qs = params.toString() ? `?${params}` : '';
      const data = await apiFetch<Supplier[]>(`/suppliers${qs}`, { token });
      setSuppliers(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <AppShell>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Fournisseurs</h1>
          <p className="mt-1 text-sm text-[var(--brand-muted)]">
            Coordonnées et dettes ouvertes
          </p>
        </div>
        {canWrite && (
          <Link
            href="/suppliers/new"
            className="rounded-xl bg-[var(--brand-rose-deep)] px-4 py-2 text-sm font-medium text-white"
          >
            Nouveau fournisseur
          </Link>
        )}
      </div>

      <form
        className="mb-4 flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void load();
        }}
      >
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Nom, téléphone, email…"
          className="w-full max-w-xs rounded-xl border border-[rgba(44,36,32,0.12)] bg-white/80 px-3 py-2 text-sm"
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
                <th className="px-4 py-3 font-medium">Nom</th>
                <th className="px-4 py-3 font-medium">Téléphone</th>
                <th className="px-4 py-3 font-medium">Achats</th>
                <th className="px-4 py-3 font-medium">Dette</th>
                <th className="px-4 py-3 font-medium">Statut</th>
              </tr>
            </thead>
            <tbody>
              {suppliers.map((s) => (
                <tr
                  key={s.id}
                  className="border-b border-[rgba(44,36,32,0.05)] last:border-0"
                >
                  <td className="px-4 py-3">
                    <Link
                      href={`/suppliers/${s.id}`}
                      className="font-medium underline-offset-2 hover:underline"
                    >
                      {s.name}
                    </Link>
                  </td>
                  <td className="px-4 py-3">{s.phone || '—'}</td>
                  <td className="px-4 py-3">{s._count?.purchases ?? 0}</td>
                  <td className="px-4 py-3">
                    {formatFcfa(s.debtTotal ?? 0)}
                  </td>
                  <td className="px-4 py-3">
                    {s.isActive ? 'Actif' : 'Inactif'}
                  </td>
                </tr>
              ))}
              {suppliers.length === 0 && (
                <tr>
                  <td
                    colSpan={5}
                    className="px-4 py-6 text-center text-[var(--brand-muted)]"
                  >
                    Aucun fournisseur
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
