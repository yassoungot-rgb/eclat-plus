'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { formatFcfa } from '@eclat-plus/shared';
import { AppShell } from '@/components/AppShell';
import {
  apiFetch,
  getStoredToken,
  isCourier,
  getStoredUser,
  type CourierMission,
} from '@/lib/api';

const STATUS_LABELS: Record<string, string> = {
  ASSIGNED: 'À prendre',
  OUT_FOR_DELIVERY: 'En route',
  DELIVERED: 'Livrée',
  DELIVERY_FAILED: 'Échec',
  RETURNED_TO_STORE: 'Retour',
  CANCELLED: 'Annulée',
};

export default function CourierHomePage() {
  const user = getStoredUser();
  const [missions, setMissions] = useState<CourierMission[]>([]);
  const [collections, setCollections] = useState<{
    heldAmount: number;
    requestedAmount: number;
    remittedAmount: number;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function load() {
    const token = getStoredToken();
    if (!token) return;
    try {
      const [m, c] = await Promise.all([
        apiFetch<CourierMission[]>('/courier/missions', { token }),
        apiFetch<{
          heldAmount: number;
          requestedAmount: number;
          remittedAmount: number;
        }>('/courier/collections', { token }),
      ]);
      setMissions(m);
      setCollections(c);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur');
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function requestRemittance() {
    const token = getStoredToken();
    if (!token) return;
    setBusy(true);
    setError(null);
    try {
      await apiFetch('/courier/remittance/request', {
        method: 'POST',
        token,
        body: JSON.stringify({}),
      });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur');
    } finally {
      setBusy(false);
    }
  }

  if (!isCourier(user)) {
    return (
      <AppShell>
        <p className="text-sm text-[var(--brand-muted)]">
          Espace réservé aux livreurs.
        </p>
      </AppShell>
    );
  }

  const active = missions.filter((m) =>
    ['ASSIGNED', 'OUT_FOR_DELIVERY', 'DELIVERY_FAILED'].includes(
      m.delivery.status,
    ),
  );
  const done = missions.filter((m) =>
    ['DELIVERED', 'RETURNED_TO_STORE', 'CANCELLED'].includes(m.delivery.status),
  );

  return (
    <AppShell>
      <header className="mb-5">
        <h1 className="text-2xl font-semibold sm:text-3xl">Mes courses</h1>
        <p className="mt-1 text-sm text-[var(--brand-muted)]">
          Missions du jour — smartphone
        </p>
      </header>

      {error ? (
        <p className="mb-4 rounded-lg bg-[#fde8e8] px-3 py-2 text-sm text-[#8a2f2f]">
          {error}
        </p>
      ) : null}

      {collections ? (
        <section className="mb-5 rounded-2xl border border-[rgba(184,148,63,0.25)] bg-white/75 p-4 text-sm">
          <p>
            Détenu : <strong>{formatFcfa(collections.heldAmount)}</strong>
          </p>
          <p className="text-[var(--brand-muted)]">
            Demande en cours : {formatFcfa(collections.requestedAmount)} · Déjà
            reversé : {formatFcfa(collections.remittedAmount)}
          </p>
          {collections.heldAmount > collections.requestedAmount ? (
            <button
              type="button"
              disabled={busy}
              onClick={requestRemittance}
              className="mt-3 w-full rounded-xl bg-[var(--brand-rose-deep)] px-4 py-3 font-semibold text-white disabled:opacity-50 sm:w-auto"
            >
              Demander le reversement
            </button>
          ) : null}
        </section>
      ) : null}

      <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-[var(--brand-muted)]">
        En cours ({active.length})
      </h2>
      <ul className="mb-6 space-y-3">
        {active.map((m) => (
          <li key={m.id}>
            <Link
              href={`/courier/${m.deliveryId}`}
              className="block rounded-2xl border border-[rgba(44,36,32,0.1)] bg-white/80 p-4 transition active:scale-[0.99]"
            >
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-semibold">
                  {m.delivery.recipientName}
                </span>
                <span className="text-xs font-medium text-[var(--brand-muted)]">
                  {STATUS_LABELS[m.delivery.status] ?? m.delivery.status}
                </span>
              </div>
              <p className="mt-1 text-sm">{m.delivery.recipientPhone}</p>
              <p className="text-sm text-[var(--brand-muted)]">
                {m.delivery.address}, {m.delivery.city}
              </p>
              <p className="mt-2 text-sm font-medium">
                {m.delivery.order
                  ? formatFcfa(m.delivery.order.total)
                  : formatFcfa(m.delivery.deliveryFee)}
              </p>
            </Link>
          </li>
        ))}
        {active.length === 0 ? (
          <li className="text-sm text-[var(--brand-muted)]">
            Aucune course active.
          </li>
        ) : null}
      </ul>

      {done.length > 0 ? (
        <>
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-[var(--brand-muted)]">
            Terminées
          </h2>
          <ul className="space-y-2">
            {done.map((m) => (
              <li key={m.id}>
                <Link
                  href={`/courier/${m.deliveryId}`}
                  className="block rounded-xl border border-[rgba(44,36,32,0.06)] bg-white/50 px-4 py-3 text-sm"
                >
                  {m.delivery.recipientName} ·{' '}
                  {STATUS_LABELS[m.delivery.status] ?? m.delivery.status}
                </Link>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </AppShell>
  );
}
