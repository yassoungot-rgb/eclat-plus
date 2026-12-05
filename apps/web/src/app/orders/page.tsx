'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { formatFcfa, ORDER_SOURCES } from '@eclat-plus/shared';
import { AppShell } from '@/components/AppShell';
import {
  apiFetch,
  canWriteOrders,
  getStoredToken,
  getStoredUser,
  type Order,
} from '@/lib/api';

export default function OrdersPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [q, setQ] = useState('');
  const [phone, setPhone] = useState('');
  const [number, setNumber] = useState('');
  const [source, setSource] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const canWrite = canWriteOrders(getStoredUser());

  async function load() {
    const token = getStoredToken();
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      if (phone.trim()) params.set('phone', phone.trim());
      if (number.trim()) params.set('number', number.trim());
      if (source) params.set('source', source);
      if (dateFrom) params.set('dateFrom', dateFrom);
      if (dateTo) params.set('dateTo', dateTo);
      const qs = params.toString() ? `?${params}` : '';
      const data = await apiFetch<Order[]>(`/orders${qs}`, { token });
      setOrders(data);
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
          <h1 className="text-2xl font-semibold">Commandes</h1>
          <p className="mt-1 text-sm text-[var(--brand-muted)]">
            Recherche par n°, client, téléphone, date, source
          </p>
        </div>
        {canWrite && (
          <Link
            href="/orders/new"
            className="rounded-xl bg-[var(--brand-rose-deep)] px-4 py-2 text-sm font-medium text-white"
          >
            Nouvelle commande
          </Link>
        )}
      </div>

      <form
        className="mb-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6"
        onSubmit={(e) => {
          e.preventDefault();
          void load();
        }}
      >
        <input
          value={number}
          onChange={(e) => setNumber(e.target.value)}
          placeholder="N° ECLAT-…"
          className="rounded-xl border border-[rgba(44,36,32,0.12)] bg-white/80 px-3 py-2 text-sm"
        />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Client / TikTok…"
          className="rounded-xl border border-[rgba(44,36,32,0.12)] bg-white/80 px-3 py-2 text-sm"
        />
        <input
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="Téléphone"
          className="rounded-xl border border-[rgba(44,36,32,0.12)] bg-white/80 px-3 py-2 text-sm"
        />
        <select
          value={source}
          onChange={(e) => setSource(e.target.value)}
          className="rounded-xl border border-[rgba(44,36,32,0.12)] bg-white/80 px-3 py-2 text-sm"
        >
          <option value="">Toutes sources</option>
          {ORDER_SOURCES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <input
          type="date"
          value={dateFrom}
          onChange={(e) => setDateFrom(e.target.value)}
          className="rounded-xl border border-[rgba(44,36,32,0.12)] bg-white/80 px-3 py-2 text-sm"
        />
        <input
          type="date"
          value={dateTo}
          onChange={(e) => setDateTo(e.target.value)}
          className="rounded-xl border border-[rgba(44,36,32,0.12)] bg-white/80 px-3 py-2 text-sm"
        />
        <button
          type="submit"
          className="rounded-xl border border-[rgba(44,36,32,0.15)] bg-white px-4 py-2 text-sm sm:col-span-2 lg:col-span-1"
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
                <th className="px-4 py-3 font-medium">N°</th>
                <th className="px-4 py-3 font-medium">Client</th>
                <th className="px-4 py-3 font-medium">Source</th>
                <th className="px-4 py-3 font-medium">Statut</th>
                <th className="px-4 py-3 font-medium">Paiement</th>
                <th className="px-4 py-3 font-medium">Total</th>
                <th className="px-4 py-3 font-medium">Date</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => (
                <tr
                  key={o.id}
                  className="border-b border-[rgba(44,36,32,0.05)] last:border-0"
                >
                  <td className="px-4 py-3">
                    <Link
                      href={`/orders/${o.id}`}
                      className="font-medium hover:underline"
                    >
                      {o.number}
                    </Link>
                  </td>
                  <td className="px-4 py-3">
                    {o.customerName || o.customer?.name || '—'}
                    <div className="text-xs text-[var(--brand-muted)]">
                      {o.customerPhone || ''}
                    </div>
                  </td>
                  <td className="px-4 py-3">{o.source}</td>
                  <td className="px-4 py-3">{o.status}</td>
                  <td className="px-4 py-3">{o.paymentStatus}</td>
                  <td className="px-4 py-3">{formatFcfa(o.total)}</td>
                  <td className="px-4 py-3">
                    {new Date(o.createdAt).toLocaleDateString('fr-FR')}
                  </td>
                </tr>
              ))}
              {orders.length === 0 && (
                <tr>
                  <td
                    colSpan={7}
                    className="px-4 py-6 text-center text-[var(--brand-muted)]"
                  >
                    Aucune commande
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
