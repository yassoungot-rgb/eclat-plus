'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  formatFcfa,
  PURCHASE_STATUSES,
  PURCHASE_STATUS_LABELS,
} from '@eclat-plus/shared';
import { AppShell } from '@/components/AppShell';
import {
  apiFetch,
  canWritePurchases,
  getStoredToken,
  getStoredUser,
  type Purchase,
  type PurchaseDebts,
} from '@/lib/api';

export default function PurchasesPage() {
  const canWrite = canWritePurchases(getStoredUser());
  const [items, setItems] = useState<Purchase[]>([]);
  const [debts, setDebts] = useState<PurchaseDebts | null>(null);
  const [status, setStatus] = useState('');
  const [unpaidOnly, setUnpaidOnly] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  async function load() {
    const token = getStoredToken();
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (status) params.set('status', status);
      if (unpaidOnly) params.set('unpaidOnly', 'true');
      const qs = params.toString() ? `?${params}` : '';
      const [list, debt] = await Promise.all([
        apiFetch<Purchase[]>(`/purchases${qs}`, { token }),
        apiFetch<PurchaseDebts>('/purchases/debts', { token }),
      ]);
      setItems(list);
      setDebts(debt);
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
          <h1 className="text-2xl font-semibold">Achats fournisseurs</h1>
          <p className="mt-1 text-sm text-[var(--brand-muted)]">
            Commandes, réceptions stock et suivi des dettes
          </p>
        </div>
        {canWrite && (
          <Link
            href="/purchases/new"
            className="rounded-xl bg-[var(--brand-rose-deep)] px-4 py-2 text-sm font-medium text-white"
          >
            Nouvelle commande
          </Link>
        )}
      </div>

      {debts && (
        <div className="mb-6 grid gap-3 sm:grid-cols-3">
          <div className="rounded-2xl border border-[rgba(184,148,63,0.2)] bg-white/70 px-4 py-3">
            <p className="text-xs text-[var(--brand-muted)]">Dette totale</p>
            <p className="text-lg font-semibold">
              {formatFcfa(debts.totals.amountDue)}
            </p>
          </div>
          <div className="rounded-2xl border border-[rgba(184,148,63,0.2)] bg-white/70 px-4 py-3">
            <p className="text-xs text-[var(--brand-muted)]">Déjà payé (ouverts)</p>
            <p className="text-lg font-semibold">
              {formatFcfa(debts.totals.amountPaid)}
            </p>
          </div>
          <div className="rounded-2xl border border-[rgba(184,148,63,0.2)] bg-white/70 px-4 py-3">
            <p className="text-xs text-[var(--brand-muted)]">Achats avec reste dû</p>
            <p className="text-lg font-semibold">{debts.totals.purchaseCount}</p>
          </div>
        </div>
      )}

      <form
        className="mb-4 flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void load();
        }}
      >
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="rounded-xl border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2 text-sm"
        >
          <option value="">Tous statuts</option>
          {PURCHASE_STATUSES.map((s) => (
            <option key={s} value={s}>
              {PURCHASE_STATUS_LABELS[s]}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={unpaidOnly}
            onChange={(e) => setUnpaidOnly(e.target.checked)}
          />
          Dettes seulement
        </label>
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
                <th className="px-4 py-3 font-medium">N°</th>
                <th className="px-4 py-3 font-medium">Fournisseur</th>
                <th className="px-4 py-3 font-medium">Statut</th>
                <th className="px-4 py-3 font-medium">Total</th>
                <th className="px-4 py-3 font-medium">Payé</th>
                <th className="px-4 py-3 font-medium">Dû</th>
              </tr>
            </thead>
            <tbody>
              {items.map((p) => (
                <tr
                  key={p.id}
                  className="border-b border-[rgba(44,36,32,0.05)] last:border-0"
                >
                  <td className="px-4 py-3">
                    <Link
                      href={`/purchases/${p.id}`}
                      className="font-medium underline-offset-2 hover:underline"
                    >
                      {p.number}
                    </Link>
                  </td>
                  <td className="px-4 py-3">{p.supplier?.name || '—'}</td>
                  <td className="px-4 py-3">
                    {PURCHASE_STATUS_LABELS[
                      p.status as keyof typeof PURCHASE_STATUS_LABELS
                    ] || p.status}
                  </td>
                  <td className="px-4 py-3">{formatFcfa(p.totalCost)}</td>
                  <td className="px-4 py-3">{formatFcfa(p.amountPaid)}</td>
                  <td className="px-4 py-3">{formatFcfa(p.amountDue)}</td>
                </tr>
              ))}
              {items.length === 0 && (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-6 text-center text-[var(--brand-muted)]"
                  >
                    Aucun achat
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
