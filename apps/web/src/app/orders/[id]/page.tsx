'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  formatFcfa,
  ORDER_PHASE4_TRANSITIONS,
  type OrderStatus,
} from '@eclat-plus/shared';
import { AppShell } from '@/components/AppShell';
import {
  apiFetch,
  canCancelOrders,
  canWriteOrders,
  getStoredToken,
  getStoredUser,
  type Order,
  type Product,
} from '@/lib/api';

export default function OrderDetailPage() {
  const params = useParams<{ id: string }>();
  const user = getStoredUser();
  const canWrite = canWriteOrders(user);
  const canCancel = canCancelOrders(user);
  const [order, setOrder] = useState<Order | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [cancelReason, setCancelReason] = useState('');

  async function load() {
    const token = getStoredToken();
    if (!token || !params.id) return;
    try {
      const [o, p] = await Promise.all([
        apiFetch<Order>(`/orders/${params.id}`, { token }),
        apiFetch<Product[]>('/products?activeOnly=true', { token }).catch(
          () => [] as Product[],
        ),
      ]);
      setOrder(o);
      setProducts(p);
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
    if (!order) return;
    const token = getStoredToken();
    if (!token) return;
    setBusy(true);
    setError(null);
    try {
      const endpoint =
        status === 'CANCELLED'
          ? `/orders/${order.id}/cancel`
          : `/orders/${order.id}/transition`;
      const body =
        status === 'CANCELLED'
          ? { cancelReason: cancelReason || undefined }
          : { status };
      const updated = await apiFetch<Order>(endpoint, {
        method: 'POST',
        token,
        body: JSON.stringify(body),
      });
      setOrder(updated);
      // Refresh product stock snapshot if useful
      if (status === 'CONFIRMED' || status === 'CANCELLED') {
        const refreshed = await apiFetch<Product[]>(
          '/products?activeOnly=true',
          { token },
        ).catch(() => products);
        setProducts(refreshed);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur');
    } finally {
      setBusy(false);
    }
  }

  async function markPaid(paid: boolean) {
    if (!order) return;
    const token = getStoredToken();
    if (!token) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await apiFetch<Order>(`/orders/${order.id}`, {
        method: 'PATCH',
        token,
        body: JSON.stringify({ paymentStatus: paid ? 'PAID' : 'UNPAID' }),
      });
      setOrder(updated);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur');
    } finally {
      setBusy(false);
    }
  }

  if (!order && !error) {
    return (
      <AppShell>
        <p className="text-sm text-[var(--brand-muted)]">Chargement…</p>
      </AppShell>
    );
  }

  if (!order) {
    return (
      <AppShell>
        <p className="text-sm text-red-700">{error}</p>
      </AppShell>
    );
  }

  const nextStatuses =
    ORDER_PHASE4_TRANSITIONS[order.status as OrderStatus] ?? [];
  const productSnap = Object.fromEntries(products.map((p) => [p.id, p]));

  return (
    <AppShell>
      <div className="mb-6">
        <Link
          href="/orders"
          className="text-sm text-[var(--brand-muted)] hover:underline"
        >
          ← Commandes
        </Link>
        <h1 className="mt-2 text-2xl font-semibold">{order.number}</h1>
        <p className="mt-1 text-sm text-[var(--brand-muted)]">
          {order.source} · {order.status} · paiement {order.paymentStatus}
        </p>
      </div>

      {error && <p className="mb-3 text-sm text-red-700">{error}</p>}

      <div className="mb-6 grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border border-[rgba(184,148,63,0.2)] bg-white/70 p-5 text-sm">
          <h2 className="mb-3 font-semibold">Client</h2>
          <p>{order.customerName || '—'}</p>
          <p className="text-[var(--brand-muted)]">{order.customerPhone || ''}</p>
          {order.customerId && (
            <Link
              href={`/customers/${order.customerId}`}
              className="mt-2 inline-block text-[var(--brand-rose-deep)] hover:underline"
            >
              Fiche client
            </Link>
          )}
          {order.tiktokLiveId && (
            <p className="mt-2">TikTok live : {order.tiktokLiveId}</p>
          )}
          {order.requiresDelivery && (
            <div className="mt-3 text-[var(--brand-muted)]">
              <p>Adresse : {order.deliveryAddress || '—'}</p>
              <p>
                {order.deliveryCity || '—'}
                {order.deliveryDistrict ? ` · ${order.deliveryDistrict}` : ''}
              </p>
            </div>
          )}
          {order.notes && <p className="mt-3">Notes : {order.notes}</p>}
        </section>

        <section className="rounded-2xl border border-[rgba(184,148,63,0.2)] bg-white/70 p-5 text-sm">
          <h2 className="mb-3 font-semibold">Totaux</h2>
          <p>Sous-total : {formatFcfa(order.subtotal)}</p>
          <p>Remise : {formatFcfa(order.discountAmount)}</p>
          <p>Livraison : {formatFcfa(order.deliveryFee)}</p>
          <p className="mt-2 text-base font-semibold">
            Total : {formatFcfa(order.total)}
          </p>
          {canWrite &&
            order.status !== 'CANCELLED' &&
            ![
              'ASSIGNED',
              'OUT_FOR_DELIVERY',
              'DELIVERED',
              'DELIVERY_FAILED',
              'RETURNED_TO_STORE',
            ].includes(order.status) && (
              <div className="mt-4 flex flex-wrap gap-2">
                {order.paymentStatus !== 'PAID' ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void markPaid(true)}
                    className="rounded-xl border border-[rgba(44,36,32,0.15)] bg-white px-3 py-2 text-sm"
                  >
                    Marquer payé
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void markPaid(false)}
                    className="rounded-xl border border-[rgba(44,36,32,0.15)] bg-white px-3 py-2 text-sm"
                  >
                    Marquer non payé
                  </button>
                )}
              </div>
            )}
        </section>
      </div>

      <section className="mb-6 overflow-x-auto rounded-2xl border border-[rgba(184,148,63,0.2)] bg-white/70">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b border-[rgba(44,36,32,0.08)] text-[var(--brand-muted)]">
            <tr>
              <th className="px-4 py-3 font-medium">SKU</th>
              <th className="px-4 py-3 font-medium">Produit</th>
              <th className="px-4 py-3 font-medium">Qté</th>
              <th className="px-4 py-3 font-medium">P.U.</th>
              <th className="px-4 py-3 font-medium">Remise</th>
              <th className="px-4 py-3 font-medium">Total</th>
              <th className="px-4 py-3 font-medium">Stock dispo</th>
            </tr>
          </thead>
          <tbody>
            {order.items.map((item) => (
              <tr
                key={item.id}
                className="border-b border-[rgba(44,36,32,0.05)] last:border-0"
              >
                <td className="px-4 py-3">{item.sku}</td>
                <td className="px-4 py-3">{item.productName}</td>
                <td className="px-4 py-3">{item.quantity}</td>
                <td className="px-4 py-3">{formatFcfa(item.unitPrice)}</td>
                <td className="px-4 py-3">{formatFcfa(item.discount)}</td>
                <td className="px-4 py-3">{formatFcfa(item.lineTotal)}</td>
                <td className="px-4 py-3">
                  {productSnap[item.productId]?.quantityAvailable ?? '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {canWrite && nextStatuses.length > 0 && (
        <section className="rounded-2xl border border-[rgba(184,148,63,0.2)] bg-white/70 p-5">
          <h2 className="mb-3 font-semibold">Transitions</h2>
          <div className="flex flex-wrap gap-2">
            {nextStatuses
              .filter((s) => s !== 'CANCELLED')
              .map((s) => (
                <button
                  key={s}
                  type="button"
                  disabled={busy}
                  onClick={() => void transition(s)}
                  className="rounded-xl bg-[var(--brand-rose-deep)] px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
                >
                  → {s}
                </button>
              ))}
          </div>
          {canCancel && nextStatuses.includes('CANCELLED') && (
            <div className="mt-4 flex flex-wrap items-end gap-2">
              <label className="block text-sm">
                <span className="mb-1 block text-[var(--brand-muted)]">
                  Motif annulation
                </span>
                <input
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  className="rounded-xl border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2"
                />
              </label>
              <button
                type="button"
                disabled={busy}
                onClick={() => void transition('CANCELLED')}
                className="rounded-xl border border-red-300 bg-red-50 px-4 py-2 text-sm font-medium text-red-800 disabled:opacity-60"
              >
                Annuler la commande
              </button>
            </div>
          )}
          {order.cancelReason && (
            <p className="mt-3 text-sm text-[var(--brand-muted)]">
              Annulée : {order.cancelReason}
            </p>
          )}
        </section>
      )}
    </AppShell>
  );
}
