'use client';

import { useRouter } from 'next/navigation';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import { formatFcfa, ORDER_SOURCES } from '@eclat-plus/shared';
import { AppShell } from '@/components/AppShell';
import {
  apiFetch,
  canWriteOrders,
  getStoredToken,
  getStoredUser,
  type Customer,
  type Product,
} from '@/lib/api';

type LineDraft = {
  key: string;
  productId: string;
  quantity: number;
  discount: number;
};

export default function NewOrderPage() {
  const router = useRouter();
  const canWrite = canWriteOrders(getStoredUser());
  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [source, setSource] = useState<(typeof ORDER_SOURCES)[number]>('PHONE');
  const [customerId, setCustomerId] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [discountAmount, setDiscountAmount] = useState(0);
  const [deliveryFee, setDeliveryFee] = useState(0);
  const [requiresDelivery, setRequiresDelivery] = useState(false);
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [deliveryCity, setDeliveryCity] = useState('');
  const [deliveryDistrict, setDeliveryDistrict] = useState('');
  const [tiktokLiveId, setTiktokLiveId] = useState('');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<LineDraft[]>([
    { key: '1', productId: '', quantity: 1, discount: 0 },
  ]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) return;
    void Promise.all([
      apiFetch<Product[]>('/products?activeOnly=true', { token }),
      apiFetch<Customer[]>('/customers?limit=200', { token }),
    ])
      .then(([p, c]) => {
        setProducts(p);
        setCustomers(c);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Erreur'));
  }, []);

  const productMap = useMemo(
    () => Object.fromEntries(products.map((p) => [p.id, p])),
    [products],
  );

  const preview = useMemo(() => {
    let subtotal = 0;
    for (const line of lines) {
      const p = productMap[line.productId];
      if (!p) continue;
      subtotal += Math.max(0, p.salePrice * line.quantity - (line.discount || 0));
    }
    const total = Math.max(0, subtotal - discountAmount) + deliveryFee;
    return { subtotal, total };
  }, [lines, productMap, discountAmount, deliveryFee]);

  if (!canWrite) {
    return (
      <AppShell>
        <p className="text-sm text-red-700">Droits insuffisants.</p>
      </AppShell>
    );
  }

  function onCustomerPick(id: string) {
    setCustomerId(id);
    const c = customers.find((x) => x.id === id);
    if (c) {
      setCustomerName(c.name);
      setCustomerPhone(c.phone || '');
      if (c.address) setDeliveryAddress(c.address);
      if (c.city) setDeliveryCity(c.city);
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const token = getStoredToken();
    if (!token) return;
    const items = lines
      .filter((l) => l.productId)
      .map((l) => ({
        productId: l.productId,
        quantity: l.quantity,
        discount: l.discount || 0,
      }));
    if (items.length === 0) {
      setError('Ajoutez au moins une ligne produit');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const created = await apiFetch<{ id: string }>('/orders', {
        method: 'POST',
        token,
        body: JSON.stringify({
          source,
          customerId: customerId || undefined,
          customerName: customerName || undefined,
          customerPhone: customerPhone || undefined,
          discountAmount,
          deliveryFee: requiresDelivery ? deliveryFee : 0,
          notes: notes || undefined,
          requiresDelivery,
          deliveryAddress: requiresDelivery ? deliveryAddress || undefined : undefined,
          deliveryCity: requiresDelivery ? deliveryCity || undefined : undefined,
          deliveryDistrict: requiresDelivery
            ? deliveryDistrict || undefined
            : undefined,
          tiktokLiveId:
            source === 'TIKTOK_LIVE' ? tiktokLiveId || undefined : undefined,
          items,
        }),
      });
      router.push(`/orders/${created.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur');
    } finally {
      setSaving(false);
    }
  }

  return (
    <AppShell>
      <h1 className="mb-6 text-2xl font-semibold">Nouvelle commande</h1>
      <form onSubmit={onSubmit} className="space-y-6">
        <section className="grid gap-4 rounded-2xl border border-[rgba(184,148,63,0.2)] bg-white/70 p-6 md:grid-cols-2">
          <label className="block text-sm">
            <span className="mb-1 block text-[var(--brand-muted)]">Source</span>
            <select
              value={source}
              onChange={(e) =>
                setSource(e.target.value as (typeof ORDER_SOURCES)[number])
              }
              className="w-full rounded-xl border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2"
            >
              {ORDER_SOURCES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-[var(--brand-muted)]">Client</span>
            <select
              value={customerId}
              onChange={(e) => onCustomerPick(e.target.value)}
              className="w-full rounded-xl border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2"
            >
              <option value="">— Occasionnel / nouveau —</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.phone ? `(${c.phone})` : ''}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-[var(--brand-muted)]">Nom client</span>
            <input
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              className="w-full rounded-xl border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2"
            />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-[var(--brand-muted)]">Téléphone</span>
            <input
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
              className="w-full rounded-xl border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2"
            />
          </label>
          {source === 'TIKTOK_LIVE' && (
            <label className="block text-sm md:col-span-2">
              <span className="mb-1 block text-[var(--brand-muted)]">
                Id live TikTok (optionnel)
              </span>
              <input
                value={tiktokLiveId}
                onChange={(e) => setTiktokLiveId(e.target.value)}
                className="w-full rounded-xl border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2"
              />
            </label>
          )}
        </section>

        <section className="rounded-2xl border border-[rgba(184,148,63,0.2)] bg-white/70 p-6">
          <h2 className="mb-3 font-semibold">Lignes</h2>
          <div className="space-y-3">
            {lines.map((line, idx) => (
              <div
                key={line.key}
                className="grid gap-2 md:grid-cols-[1fr_100px_100px_auto]"
              >
                <select
                  value={line.productId}
                  onChange={(e) => {
                    const next = [...lines];
                    next[idx] = { ...line, productId: e.target.value };
                    setLines(next);
                  }}
                  className="rounded-xl border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2 text-sm"
                  required
                >
                  <option value="">Produit…</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.sku} — {p.name} ({formatFcfa(p.salePrice)}) · dispo{' '}
                      {p.quantityAvailable}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  value={line.quantity}
                  onChange={(e) => {
                    const next = [...lines];
                    next[idx] = {
                      ...line,
                      quantity: Math.max(1, Number(e.target.value) || 1),
                    };
                    setLines(next);
                  }}
                  className="rounded-xl border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2 text-sm"
                />
                <input
                  type="number"
                  min={0}
                  value={line.discount}
                  onChange={(e) => {
                    const next = [...lines];
                    next[idx] = {
                      ...line,
                      discount: Math.max(0, Number(e.target.value) || 0),
                    };
                    setLines(next);
                  }}
                  placeholder="Remise"
                  className="rounded-xl border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2 text-sm"
                />
                <button
                  type="button"
                  onClick={() =>
                    setLines(lines.filter((l) => l.key !== line.key))
                  }
                  className="rounded-xl border border-[rgba(44,36,32,0.15)] px-3 py-2 text-sm"
                  disabled={lines.length === 1}
                >
                  Retirer
                </button>
              </div>
            ))}
          </div>
          <button
            type="button"
            className="mt-3 text-sm font-medium text-[var(--brand-rose-deep)]"
            onClick={() =>
              setLines([
                ...lines,
                {
                  key: String(Date.now()),
                  productId: '',
                  quantity: 1,
                  discount: 0,
                },
              ])
            }
          >
            + Ajouter une ligne
          </button>
        </section>

        <section className="grid gap-4 rounded-2xl border border-[rgba(184,148,63,0.2)] bg-white/70 p-6 md:grid-cols-2">
          <label className="flex items-center gap-2 text-sm md:col-span-2">
            <input
              type="checkbox"
              checked={requiresDelivery}
              onChange={(e) => setRequiresDelivery(e.target.checked)}
            />
            Livraison à domicile
          </label>
          {requiresDelivery && (
            <>
              <label className="block text-sm">
                <span className="mb-1 block text-[var(--brand-muted)]">
                  Adresse
                </span>
                <input
                  value={deliveryAddress}
                  onChange={(e) => setDeliveryAddress(e.target.value)}
                  className="w-full rounded-xl border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2"
                />
              </label>
              <label className="block text-sm">
                <span className="mb-1 block text-[var(--brand-muted)]">
                  Commune
                </span>
                <input
                  value={deliveryCity}
                  onChange={(e) => setDeliveryCity(e.target.value)}
                  className="w-full rounded-xl border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2"
                />
              </label>
              <label className="block text-sm">
                <span className="mb-1 block text-[var(--brand-muted)]">
                  Quartier
                </span>
                <input
                  value={deliveryDistrict}
                  onChange={(e) => setDeliveryDistrict(e.target.value)}
                  className="w-full rounded-xl border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2"
                />
              </label>
              <label className="block text-sm">
                <span className="mb-1 block text-[var(--brand-muted)]">
                  Frais livraison (FCFA)
                </span>
                <input
                  type="number"
                  min={0}
                  value={deliveryFee}
                  onChange={(e) =>
                    setDeliveryFee(Math.max(0, Number(e.target.value) || 0))
                  }
                  className="w-full rounded-xl border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2"
                />
              </label>
            </>
          )}
          <label className="block text-sm">
            <span className="mb-1 block text-[var(--brand-muted)]">
              Remise globale (FCFA)
            </span>
            <input
              type="number"
              min={0}
              value={discountAmount}
              onChange={(e) =>
                setDiscountAmount(Math.max(0, Number(e.target.value) || 0))
              }
              className="w-full rounded-xl border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2"
            />
          </label>
          <label className="block text-sm md:col-span-2">
            <span className="mb-1 block text-[var(--brand-muted)]">Notes</span>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              className="w-full rounded-xl border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2"
            />
          </label>
        </section>

        <div className="rounded-2xl border border-[rgba(184,148,63,0.25)] bg-white/80 p-4 text-sm">
          <p>Sous-total : {formatFcfa(preview.subtotal)}</p>
          <p className="mt-1 font-semibold">Total : {formatFcfa(preview.total)}</p>
        </div>

        {error && <p className="text-sm text-red-700">{error}</p>}
        <button
          type="submit"
          disabled={saving}
          className="rounded-xl bg-[var(--brand-rose-deep)] px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
        >
          {saving ? 'Création…' : 'Créer la commande'}
        </button>
      </form>
    </AppShell>
  );
}
