'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  DELIVERY_STATUS_TRANSITIONS,
  formatFcfa,
  PAYMENT_METHODS,
  PAYMENT_METHOD_LABELS,
  type OrderStatus,
  type PaymentMethod,
} from '@eclat-plus/shared';
import { AppShell } from '@/components/AppShell';
import {
  apiFetch,
  canManageDeliveries,
  getStoredToken,
  getStoredUser,
  type Delivery,
} from '@/lib/api';

const STATUS_LABELS: Record<string, string> = {
  READY_FOR_DELIVERY: 'Prête',
  ASSIGNED: 'Affectée',
  OUT_FOR_DELIVERY: 'En cours',
  DELIVERED: 'Livrée',
  DELIVERY_FAILED: 'Échec',
  RETURNED_TO_STORE: 'Retour boutique',
  CANCELLED: 'Annulée',
};

export default function DeliveryDetailPage() {
  const params = useParams<{ id: string }>();
  const user = getStoredUser();
  const canManage = canManageDeliveries(user);
  const [delivery, setDelivery] = useState<Delivery | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notes, setNotes] = useState('');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('CASH');

  async function load() {
    const token = getStoredToken();
    if (!token || !params.id) return;
    try {
      const d = await apiFetch<Delivery>(`/deliveries/${params.id}`, { token });
      setDelivery(d);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur');
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.id]);

  async function transition(status: OrderStatus) {
    if (!delivery) return;
    const token = getStoredToken();
    if (!token) return;
    setBusy(true);
    setError(null);
    try {
      const body: Record<string, unknown> = { status };
      if (notes.trim()) body.notes = notes.trim();
      if (status === 'DELIVERED' && amount) {
        body.collectedAmount = Number(amount);
        body.paymentMethod = method;
      }
      const updated = await apiFetch<Delivery>(
        `/deliveries/${delivery.id}/transition`,
        {
          method: 'POST',
          token,
          body: JSON.stringify(body),
        },
      );
      setDelivery(updated);
      setNotes('');
      setAmount('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur');
    } finally {
      setBusy(false);
    }
  }

  if (!delivery && !error) {
    return (
      <AppShell>
        <p className="text-[var(--brand-muted)]">Chargement…</p>
      </AppShell>
    );
  }

  if (!delivery) {
    return (
      <AppShell>
        <p className="text-[#8a2f2f]">{error}</p>
        <Link href="/deliveries" className="mt-4 inline-block text-sm underline">
          Retour
        </Link>
      </AppShell>
    );
  }

  const next =
    DELIVERY_STATUS_TRANSITIONS[delivery.status as OrderStatus] ?? [];

  return (
    <AppShell>
      <Link
        href="/deliveries"
        className="mb-4 inline-block text-sm text-[var(--brand-muted)] underline"
      >
        ← Livraisons
      </Link>

      <header className="mb-6">
        <h1 className="text-2xl font-semibold">{delivery.trackingCode}</h1>
        <p className="mt-1 text-sm text-[var(--brand-muted)]">
          {STATUS_LABELS[delivery.status] ?? delivery.status}
          {delivery.order ? ` · ${delivery.order.number}` : ''}
        </p>
      </header>

      {error ? (
        <p className="mb-4 rounded-lg bg-[#fde8e8] px-3 py-2 text-sm text-[#8a2f2f]">
          {error}
        </p>
      ) : null}

      <section className="mb-6 space-y-2 rounded-2xl border border-[rgba(44,36,32,0.08)] bg-white/70 p-4 text-sm">
        <p>
          <strong>{delivery.recipientName}</strong> · {delivery.recipientPhone}
        </p>
        <p>
          {delivery.address}, {delivery.city}
        </p>
        <p>
          Total commande :{' '}
          {delivery.order ? formatFcfa(delivery.order.total) : '—'} · Frais :{' '}
          {formatFcfa(delivery.deliveryFee)}
        </p>
        {delivery.notes ? <p>Notes : {delivery.notes}</p> : null}
        {delivery.order?.items && (
          <ul className="mt-2 list-inside list-disc">
            {delivery.order.items.map((it) => (
              <li key={it.id}>
                {it.quantity}× {it.productName} ({formatFcfa(it.lineTotal)})
              </li>
            ))}
          </ul>
        )}
        {delivery.assignments?.[0]?.courier ? (
          <p>
            Livreur : {delivery.assignments[0].courier.name} (
            {delivery.assignments[0].status})
          </p>
        ) : null}
      </section>

      {delivery.payments && delivery.payments.length > 0 ? (
        <section className="mb-6">
          <h2 className="mb-2 font-semibold">Encaissements terrain</h2>
          <ul className="space-y-1 text-sm">
            {delivery.payments.map((p) => (
              <li key={p.id}>
                {formatFcfa(p.amount)} · {p.method}
                {p.remittedAt
                  ? ' · reversé'
                  : p.remittanceRequestedAt
                    ? ' · demande reversement'
                    : ' · détenu'}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {canManage && next.length > 0 ? (
        <section className="rounded-2xl border border-[rgba(184,148,63,0.25)] bg-white/70 p-4">
          <h2 className="mb-3 font-semibold">Transitions</h2>
          <label className="mb-3 block text-sm">
            Observation
            <textarea
              className="mt-1 w-full rounded-lg border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </label>
          {next.includes('DELIVERED') ? (
            <div className="mb-3 flex flex-wrap gap-3 text-sm">
              <label>
                Montant encaissé
                <input
                  type="number"
                  min={0}
                  className="mt-1 block rounded-lg border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="FCFA"
                />
              </label>
              <label>
                Moyen
                <select
                  className="mt-1 block rounded-lg border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2"
                  value={method}
                  onChange={(e) => setMethod(e.target.value as PaymentMethod)}
                >
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {PAYMENT_METHOD_LABELS[m]}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          ) : null}
          <div className="flex flex-wrap gap-2">
            {next.map((s) => (
              <button
                key={s}
                type="button"
                disabled={busy}
                onClick={() => transition(s)}
                className="rounded-xl border border-[rgba(44,36,32,0.15)] bg-white px-3 py-2 text-sm font-medium disabled:opacity-50"
              >
                → {STATUS_LABELS[s] ?? s}
              </button>
            ))}
          </div>
        </section>
      ) : null}
    </AppShell>
  );
}
