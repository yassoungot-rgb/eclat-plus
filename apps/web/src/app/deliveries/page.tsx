'use client';

import Link from 'next/link';
import { FormEvent, useEffect, useState } from 'react';
import { formatFcfa } from '@eclat-plus/shared';
import { AppShell } from '@/components/AppShell';
import {
  apiFetch,
  canConfirmRemittance,
  canManageDeliveries,
  canViewDeliveryReports,
  getStoredToken,
  getStoredUser,
  type CourierUser,
  type DailyCourierReport,
  type Delivery,
  type DeliveryPayment,
  type Order,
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

export default function DeliveriesPage() {
  const user = getStoredUser();
  const canManage = canManageDeliveries(user);
  const canRemit = canConfirmRemittance(user);
  const canReport = canViewDeliveryReports(user);

  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [readyOrders, setReadyOrders] = useState<Order[]>([]);
  const [couriers, setCouriers] = useState<CourierUser[]>([]);
  const [pendingRemit, setPendingRemit] = useState<DeliveryPayment[]>([]);
  const [report, setReport] = useState<DailyCourierReport[]>([]);
  const [selectedOrders, setSelectedOrders] = useState<string[]>([]);
  const [courierId, setCourierId] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<'board' | 'remit' | 'report'>('board');

  async function load() {
    const token = getStoredToken();
    if (!token) return;
    try {
      const q = statusFilter ? `?status=${statusFilter}` : '';
      const [d, c] = await Promise.all([
        apiFetch<Delivery[]>(`/deliveries${q}`, { token }),
        canManage
          ? apiFetch<CourierUser[]>('/deliveries/couriers', { token })
          : Promise.resolve([] as CourierUser[]),
      ]);
      setDeliveries(d);
      setCouriers(c);
      if (c[0] && !courierId) setCourierId(c[0].id);

      if (canManage) {
        const orders = await apiFetch<Order[]>(
          '/orders?status=READY_FOR_DELIVERY&limit=50',
          { token },
        );
        setReadyOrders(orders.filter((o) => o.requiresDelivery));
      }

      if (canRemit) {
        const pending = await apiFetch<DeliveryPayment[]>(
          '/deliveries/remittances/pending',
          { token },
        );
        setPendingRemit(pending);
      }

      if (canReport) {
        const daily = await apiFetch<{ reports: DailyCourierReport[] }>(
          '/deliveries/reports/daily',
          { token },
        );
        setReport(daily.reports);
      }
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur');
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter]);

  function toggleOrder(id: string) {
    setSelectedOrders((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }

  async function onAssign(e: FormEvent) {
    e.preventDefault();
    const token = getStoredToken();
    if (!token || !courierId || selectedOrders.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      await apiFetch('/deliveries/assign', {
        method: 'POST',
        token,
        body: JSON.stringify({
          orderIds: selectedOrders,
          courierUserId: courierId,
        }),
      });
      setSelectedOrders([]);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur');
    } finally {
      setBusy(false);
    }
  }

  async function confirmRemit(ids: string[]) {
    const token = getStoredToken();
    if (!token) return;
    setBusy(true);
    setError(null);
    try {
      await apiFetch('/deliveries/remittances/confirm', {
        method: 'POST',
        token,
        body: JSON.stringify({ deliveryPaymentIds: ids }),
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
        <h1 className="text-2xl font-semibold sm:text-3xl">Livraisons</h1>
        <p className="mt-1 text-sm text-[var(--brand-muted)]">
          Affectation livreurs, suivi, reversements et rapport journalier
        </p>
      </header>

      <div className="mb-4 flex flex-wrap gap-2">
        {(
          [
            ['board', 'Suivi'],
            ...(canRemit ? [['remit', 'Reversements']] : []),
            ...(canReport ? [['report', 'Rapport jour']] : []),
          ] as Array<[typeof tab, string]>
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`rounded-lg px-3 py-2 text-sm ${
              tab === key
                ? 'bg-[rgba(201,123,132,0.2)] font-semibold'
                : 'text-[var(--brand-muted)]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {error ? (
        <p className="mb-4 rounded-lg bg-[#fde8e8] px-3 py-2 text-sm text-[#8a2f2f]">
          {error}
        </p>
      ) : null}

      {tab === 'board' && (
        <>
          {canManage && readyOrders.length > 0 ? (
            <form
              onSubmit={onAssign}
              className="mb-6 rounded-2xl border border-[rgba(184,148,63,0.25)] bg-white/70 p-4"
            >
              <h2 className="mb-3 font-semibold">Affecter des commandes prêtes</h2>
              <ul className="mb-3 space-y-2">
                {readyOrders.map((o) => (
                  <li key={o.id} className="flex items-start gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={selectedOrders.includes(o.id)}
                      onChange={() => toggleOrder(o.id)}
                      className="mt-1"
                    />
                    <span>
                      <strong>{o.number}</strong> — {o.customerName} ·{' '}
                      {o.deliveryCity}/{o.deliveryDistrict} ·{' '}
                      {formatFcfa(o.total)}
                    </span>
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap items-end gap-3">
                <label className="text-sm">
                  <span className="mb-1 block">Livreur</span>
                  <select
                    className="rounded-lg border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2"
                    value={courierId}
                    onChange={(e) => setCourierId(e.target.value)}
                  >
                    {couriers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="submit"
                  disabled={busy || selectedOrders.length === 0}
                  className="rounded-xl bg-[var(--brand-rose-deep)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                >
                  Affecter ({selectedOrders.length})
                </button>
              </div>
            </form>
          ) : null}

          <div className="mb-3">
            <select
              className="rounded-lg border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2 text-sm"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">Tous statuts</option>
              {Object.entries(STATUS_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>

          <ul className="space-y-3">
            {deliveries.map((d) => {
              const courier = d.assignments?.[0]?.courier;
              return (
                <li
                  key={d.id}
                  className="rounded-xl border border-[rgba(44,36,32,0.08)] bg-white/70 px-4 py-3"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <Link
                      href={`/deliveries/${d.id}`}
                      className="font-semibold text-[var(--brand-ink)] underline-offset-2 hover:underline"
                    >
                      {d.trackingCode}
                    </Link>
                    <span className="text-xs font-medium text-[var(--brand-muted)]">
                      {STATUS_LABELS[d.status] ?? d.status}
                    </span>
                  </div>
                  <p className="mt-1 text-sm">
                    {d.recipientName} · {d.recipientPhone}
                  </p>
                  <p className="text-sm text-[var(--brand-muted)]">
                    {d.address}, {d.city}
                    {d.order ? ` · ${d.order.number}` : ''}
                    {courier ? ` · ${courier.name}` : ''}
                  </p>
                  <p className="mt-1 text-sm font-medium">
                    {d.order ? formatFcfa(d.order.total) : null}
                    {d.deliveryFee
                      ? ` · frais ${formatFcfa(d.deliveryFee)}`
                      : ''}
                  </p>
                </li>
              );
            })}
            {deliveries.length === 0 ? (
              <li className="text-sm text-[var(--brand-muted)]">
                Aucune livraison pour ce filtre.
              </li>
            ) : null}
          </ul>
        </>
      )}

      {tab === 'remit' && canRemit && (
        <section>
          <h2 className="mb-3 font-semibold">Demandes de reversement</h2>
          {pendingRemit.length === 0 ? (
            <p className="text-sm text-[var(--brand-muted)]">
              Aucune demande en attente.
            </p>
          ) : (
            <ul className="space-y-3">
              {pendingRemit.map((p) => (
                <li
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[rgba(44,36,32,0.08)] bg-white/70 px-4 py-3 text-sm"
                >
                  <div>
                    <p className="font-medium">
                      {p.collectedBy?.name ?? 'Livreur'} — {formatFcfa(p.amount)}{' '}
                      ({p.method})
                    </p>
                    <p className="text-[var(--brand-muted)]">
                      Demandé le{' '}
                      {p.remittanceRequestedAt
                        ? new Date(p.remittanceRequestedAt).toLocaleString('fr-FR')
                        : '—'}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => confirmRemit([p.id])}
                    className="rounded-xl bg-[var(--brand-rose-deep)] px-3 py-2 font-semibold text-white disabled:opacity-50"
                  >
                    Confirmer
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {tab === 'report' && canReport && (
        <section className="overflow-x-auto">
          <h2 className="mb-3 font-semibold">Rapport journalier livreurs</h2>
          <table className="min-w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[rgba(44,36,32,0.1)] text-[var(--brand-muted)]">
                <th className="py-2 pr-3">Livreur</th>
                <th className="py-2 pr-3">Affectées</th>
                <th className="py-2 pr-3">Réussies</th>
                <th className="py-2 pr-3">Échecs</th>
                <th className="py-2 pr-3">Ventes</th>
                <th className="py-2 pr-3">Encaissé</th>
                <th className="py-2 pr-3">Frais</th>
                <th className="py-2 pr-3">Reversé</th>
                <th className="py-2">Reste</th>
              </tr>
            </thead>
            <tbody>
              {report.map((r) => (
                <tr
                  key={r.courier.id}
                  className="border-b border-[rgba(44,36,32,0.06)]"
                >
                  <td className="py-2 pr-3 font-medium">{r.courier.name}</td>
                  <td className="py-2 pr-3">{r.assigned}</td>
                  <td className="py-2 pr-3">{r.succeeded}</td>
                  <td className="py-2 pr-3">{r.failed}</td>
                  <td className="py-2 pr-3">{formatFcfa(r.sales)}</td>
                  <td className="py-2 pr-3">{formatFcfa(r.collected)}</td>
                  <td className="py-2 pr-3">{formatFcfa(r.deliveryFees)}</td>
                  <td className="py-2 pr-3">{formatFcfa(r.remitted)}</td>
                  <td className="py-2">{formatFcfa(r.remainingToRemit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </AppShell>
  );
}
