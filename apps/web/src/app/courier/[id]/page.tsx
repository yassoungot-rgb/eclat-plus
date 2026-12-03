'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  formatFcfa,
  PAYMENT_METHODS,
  PAYMENT_METHOD_LABELS,
  type PaymentMethod,
} from '@eclat-plus/shared';
import { AppShell } from '@/components/AppShell';
import {
  apiFetch,
  getStoredToken,
  type CourierMission,
  type Delivery,
} from '@/lib/api';

const STATUS_LABELS: Record<string, string> = {
  ASSIGNED: 'À prendre',
  OUT_FOR_DELIVERY: 'En route',
  DELIVERED: 'Livrée',
  DELIVERY_FAILED: 'Échec',
};

export default function CourierMissionPage() {
  const params = useParams<{ id: string }>();
  const [mission, setMission] = useState<CourierMission | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notes, setNotes] = useState('');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('CASH');
  const [showCollect, setShowCollect] = useState(false);

  async function load() {
    const token = getStoredToken();
    if (!token || !params.id) return;
    try {
      const m = await apiFetch<CourierMission>(
        `/courier/missions/${params.id}`,
        { token },
      );
      setMission(m);
      if (m.delivery.order?.total) {
        setAmount(String(m.delivery.order.total));
      }
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur');
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.id]);

  async function setStatus(
    status: string,
    extra?: { collectedAmount?: number; paymentMethod?: PaymentMethod },
  ) {
    if (!mission) return;
    const token = getStoredToken();
    if (!token) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await apiFetch<Delivery>(
        `/courier/missions/${mission.deliveryId}/status`,
        {
          method: 'POST',
          token,
          body: JSON.stringify({
            status,
            notes: notes.trim() || undefined,
            ...extra,
          }),
        },
      );
      setMission({ ...mission, delivery: updated, status: mission.status });
      setNotes('');
      setShowCollect(false);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur');
    } finally {
      setBusy(false);
    }
  }

  async function collectOnly() {
    if (!mission || !amount) return;
    const token = getStoredToken();
    if (!token) return;
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/courier/missions/${mission.deliveryId}/collect`, {
        method: 'POST',
        token,
        body: JSON.stringify({
          amount: Number(amount),
          method,
          notes: notes.trim() || undefined,
        }),
      });
      setShowCollect(false);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur');
    } finally {
      setBusy(false);
    }
  }

  if (!mission && !error) {
    return (
      <AppShell>
        <p className="text-[var(--brand-muted)]">Chargement…</p>
      </AppShell>
    );
  }

  if (!mission) {
    return (
      <AppShell>
        <p className="text-[#8a2f2f]">{error}</p>
        <Link href="/courier" className="mt-4 inline-block text-sm underline">
          Retour
        </Link>
      </AppShell>
    );
  }

  const d = mission.delivery;
  const status = d.status;

  return (
    <AppShell>
      <Link
        href="/courier"
        className="mb-4 inline-block text-sm text-[var(--brand-muted)] underline"
      >
        ← Mes courses
      </Link>

      <header className="mb-4">
        <p className="text-xs font-medium uppercase tracking-wide text-[var(--brand-muted)]">
          {STATUS_LABELS[status] ?? status} · {d.trackingCode}
        </p>
        <h1 className="mt-1 text-2xl font-semibold">{d.recipientName}</h1>
        <a
          href={`tel:${d.recipientPhone}`}
          className="mt-1 inline-block text-lg font-medium text-[var(--brand-rose-deep)]"
        >
          {d.recipientPhone}
        </a>
      </header>

      {error ? (
        <p className="mb-4 rounded-lg bg-[#fde8e8] px-3 py-2 text-sm text-[#8a2f2f]">
          {error}
        </p>
      ) : null}

      <section className="mb-4 rounded-2xl border border-[rgba(44,36,32,0.08)] bg-white/80 p-4 text-sm">
        <p className="font-medium">
          {d.address}
          {d.city ? `, ${d.city}` : ''}
        </p>
        <p className="mt-2 text-base font-semibold">
          À encaisser : {d.order ? formatFcfa(d.order.total) : '—'}
        </p>
        <p className="text-[var(--brand-muted)]">
          Frais livraison : {formatFcfa(d.deliveryFee)}
        </p>
        {d.order?.items ? (
          <ul className="mt-3 space-y-1 border-t border-[rgba(44,36,32,0.08)] pt-3">
            {d.order.items.map((it) => (
              <li key={it.id}>
                {it.quantity}× {it.productName}
              </li>
            ))}
          </ul>
        ) : null}
        {d.notes ? (
          <p className="mt-3 text-[var(--brand-muted)]">Note : {d.notes}</p>
        ) : null}
      </section>

      <label className="mb-4 block text-sm">
        Observation
        <textarea
          className="mt-1 w-full rounded-xl border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2"
          rows={2}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Client absent, paiement Wave…"
        />
      </label>

      <div className="flex flex-col gap-3">
        {status === 'ASSIGNED' ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => setStatus('OUT_FOR_DELIVERY')}
            className="w-full rounded-xl bg-[var(--brand-rose-deep)] px-4 py-3.5 text-base font-semibold text-white disabled:opacity-50"
          >
            Démarrer la course
          </button>
        ) : null}

        {status === 'OUT_FOR_DELIVERY' ? (
          <>
            {!showCollect ? (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setShowCollect(true)}
                  className="w-full rounded-xl bg-[var(--brand-rose-deep)] px-4 py-3.5 text-base font-semibold text-white disabled:opacity-50"
                >
                  Marquer livrée + encaisser
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setStatus('DELIVERY_FAILED')}
                  className="w-full rounded-xl border border-[rgba(44,36,32,0.2)] bg-white px-4 py-3 text-base font-medium disabled:opacity-50"
                >
                  Échec de livraison
                </button>
              </>
            ) : (
              <div className="space-y-3 rounded-2xl border border-[rgba(184,148,63,0.3)] bg-white/80 p-4">
                <label className="block text-sm">
                  Montant encaissé (FCFA)
                  <input
                    type="number"
                    min={0}
                    className="mt-1 w-full rounded-xl border border-[rgba(44,36,32,0.12)] px-3 py-3 text-lg"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                  />
                </label>
                <label className="block text-sm">
                  Moyen de paiement
                  <select
                    className="mt-1 w-full rounded-xl border border-[rgba(44,36,32,0.12)] px-3 py-3"
                    value={method}
                    onChange={(e) =>
                      setMethod(e.target.value as PaymentMethod)
                    }
                  >
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {PAYMENT_METHOD_LABELS[m]}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  disabled={busy || !amount}
                  onClick={() =>
                    setStatus('DELIVERED', {
                      collectedAmount: Number(amount),
                      paymentMethod: method,
                    })
                  }
                  className="w-full rounded-xl bg-[var(--brand-rose-deep)] px-4 py-3.5 font-semibold text-white disabled:opacity-50"
                >
                  Confirmer livraison
                </button>
                <button
                  type="button"
                  onClick={() => setShowCollect(false)}
                  className="w-full text-sm text-[var(--brand-muted)]"
                >
                  Annuler
                </button>
              </div>
            )}
          </>
        ) : null}

        {(status === 'DELIVERED' || status === 'DELIVERY_FAILED') && (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setShowCollect(true);
            }}
            className="w-full rounded-xl border border-[rgba(44,36,32,0.15)] bg-white px-4 py-3 font-medium disabled:opacity-50"
          >
            Ajouter un encaissement
          </button>
        )}

        {showCollect && status !== 'OUT_FOR_DELIVERY' ? (
          <div className="space-y-3 rounded-2xl border border-[rgba(184,148,63,0.3)] bg-white/80 p-4">
            <label className="block text-sm">
              Montant
              <input
                type="number"
                min={1}
                className="mt-1 w-full rounded-xl border px-3 py-3"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </label>
            <label className="block text-sm">
              Moyen
              <select
                className="mt-1 w-full rounded-xl border px-3 py-3"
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
            <button
              type="button"
              disabled={busy}
              onClick={collectOnly}
              className="w-full rounded-xl bg-[var(--brand-rose-deep)] px-4 py-3 font-semibold text-white"
            >
              Enregistrer
            </button>
          </div>
        ) : null}
      </div>

      {d.payments && d.payments.length > 0 ? (
        <section className="mt-6 text-sm">
          <h2 className="mb-2 font-semibold">Encaissements</h2>
          <ul className="space-y-1">
            {d.payments.map((p) => (
              <li key={p.id}>
                {formatFcfa(p.amount)} · {PAYMENT_METHOD_LABELS[p.method as PaymentMethod] ?? p.method}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </AppShell>
  );
}
