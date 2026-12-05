'use client';

import { useEffect, useState } from 'react';
import {
  formatFcfa,
  PAYMENT_METHODS,
  PAYMENT_METHOD_LABELS,
} from '@eclat-plus/shared';
import { AppShell } from '@/components/AppShell';
import {
  apiFetch,
  canWriteFinance,
  getStoredToken,
  getStoredUser,
  type FinancePayment,
  type Order,
} from '@/lib/api';

export default function PaymentsPage() {
  const user = getStoredUser();
  const canWrite = canWriteFinance(user);
  const [payments, setPayments] = useState<FinancePayment[]>([]);
  const [unpaid, setUnpaid] = useState<Order[]>([]);
  const [orderId, setOrderId] = useState('');
  const [method, setMethod] = useState('CASH');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function load() {
    const token = getStoredToken();
    if (!token) return;
    try {
      const [p, u] = await Promise.all([
        apiFetch<FinancePayment[]>('/finance/payments', { token }),
        apiFetch<Order[]>('/finance/payments/unpaid', { token }),
      ]);
      setPayments(p);
      setUnpaid(u);
      setOrderId((id) => id || u[0]?.id || '');
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur');
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function settle(e: React.FormEvent) {
    e.preventDefault();
    const token = getStoredToken();
    if (!token || !orderId) return;
    setBusy(true);
    try {
      await apiFetch('/finance/payments', {
        method: 'POST',
        token,
        body: JSON.stringify({ orderId, method }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell>
      <header className="mb-6">
        <h1 className="brand-display text-3xl font-bold">Encaissements</h1>
        <p className="mt-1 text-sm text-[var(--brand-muted)]">
          Recettes multi-moyens CI · créances · tout-ou-rien V1 · impayé ≠ recette
        </p>
      </header>

      {error && (
        <p className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </p>
      )}

      {canWrite && (
        <form
          onSubmit={(e) => void settle(e)}
          className="mb-8 flex flex-wrap items-end gap-3 rounded-2xl border border-[rgba(184,148,63,0.2)] bg-white/75 p-5"
        >
          <label className="text-sm">
            Créance à régler
            <select
              value={orderId}
              onChange={(e) => setOrderId(e.target.value)}
              className="mt-1 block min-w-[220px] rounded-lg border border-[rgba(44,36,32,0.15)] bg-white px-3 py-2"
              required
            >
              {unpaid.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.number} · {formatFcfa(o.total)} · {o.status}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            Moyen
            <select
              value={method}
              onChange={(e) => setMethod(e.target.value)}
              className="mt-1 block rounded-lg border border-[rgba(44,36,32,0.15)] bg-white px-3 py-2"
            >
              {PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {PAYMENT_METHOD_LABELS[m]}
                </option>
              ))}
            </select>
          </label>
          <button
            type="submit"
            disabled={busy || unpaid.length === 0}
            className="rounded-xl bg-[var(--brand-rose-deep)] px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
          >
            Encaisser (tout-ou-rien)
          </button>
        </form>
      )}

      <section className="mb-8">
        <h2 className="mb-3 text-lg font-semibold">
          Créances ouvertes ({unpaid.length})
        </h2>
        <ul className="space-y-2 text-sm">
          {unpaid.map((o) => (
            <li
              key={o.id}
              className="rounded-xl bg-white/70 px-4 py-3 flex flex-wrap justify-between gap-2"
            >
              <span>
                {o.number} · {o.customerName || 'Client'} · {o.status}
              </span>
              <span className="font-medium">{formatFcfa(o.total)}</span>
            </li>
          ))}
          {unpaid.length === 0 && (
            <li className="text-[var(--brand-muted)]">Aucune créance.</li>
          )}
        </ul>
      </section>

      <section>
        <h2 className="mb-3 text-lg font-semibold">Recettes enregistrées</h2>
        <ul className="space-y-2 text-sm">
          {payments.map((p) => (
            <li
              key={p.id}
              className="rounded-xl border border-[rgba(44,36,32,0.08)] bg-white/70 px-4 py-3 flex flex-wrap justify-between gap-2"
            >
              <span>
                {p.order?.number || '—'} · {p.kind} ·{' '}
                {PAYMENT_METHOD_LABELS[
                  p.method as keyof typeof PAYMENT_METHOD_LABELS
                ] || p.method}
              </span>
              <span className="font-medium">
                {formatFcfa(p.amount)} ·{' '}
                {new Date(p.paidAt).toLocaleString('fr-FR')}
              </span>
            </li>
          ))}
          {payments.length === 0 && (
            <li className="text-[var(--brand-muted)]">
              Aucun encaissement SALE_RECEIPT.
            </li>
          )}
        </ul>
      </section>
    </AppShell>
  );
}
