'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import {
  apiFetch,
  canWriteCustomers,
  getStoredToken,
  getStoredUser,
  type Customer,
} from '@/lib/api';

export default function CustomersPage() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [q, setQ] = useState('');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const canWrite = canWriteCustomers(getStoredUser());

  async function load() {
    const token = getStoredToken();
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (phone.trim()) params.set('phone', phone.trim());
      else if (q.trim()) params.set('q', q.trim());
      const qs = params.toString() ? `?${params}` : '';
      const data = await apiFetch<Customer[]>(`/customers${qs}`, { token });
      setCustomers(data);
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
          <h1 className="text-2xl font-semibold">Clients</h1>
          <p className="mt-1 text-sm text-[var(--brand-muted)]">
            Fiches clients — recherche par nom ou téléphone
          </p>
        </div>
        {canWrite && (
          <Link
            href="/customers/new"
            className="rounded-xl bg-[var(--brand-rose-deep)] px-4 py-2 text-sm font-medium text-white"
          >
            Nouveau client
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
          placeholder="Nom, email…"
          className="w-full max-w-xs rounded-xl border border-[rgba(44,36,32,0.12)] bg-white/80 px-3 py-2 text-sm"
        />
        <input
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="Téléphone (01/05/07…)"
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
                <th className="px-4 py-3 font-medium">Ville</th>
                <th className="px-4 py-3 font-medium">Commandes</th>
              </tr>
            </thead>
            <tbody>
              {customers.map((c) => (
                <tr
                  key={c.id}
                  className="border-b border-[rgba(44,36,32,0.05)] last:border-0"
                >
                  <td className="px-4 py-3">
                    <Link
                      href={`/customers/${c.id}`}
                      className="font-medium text-[var(--brand-ink)] underline-offset-2 hover:underline"
                    >
                      {c.name}
                    </Link>
                  </td>
                  <td className="px-4 py-3">{c.phone || '—'}</td>
                  <td className="px-4 py-3">{c.city || '—'}</td>
                  <td className="px-4 py-3">{c._count?.orders ?? 0}</td>
                </tr>
              ))}
              {customers.length === 0 && (
                <tr>
                  <td
                    colSpan={4}
                    className="px-4 py-6 text-center text-[var(--brand-muted)]"
                  >
                    Aucun client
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
