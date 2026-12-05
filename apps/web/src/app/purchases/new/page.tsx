'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { FormEvent, Suspense, useEffect, useMemo, useState } from 'react';
import { formatFcfa } from '@eclat-plus/shared';
import { AppShell } from '@/components/AppShell';
import {
  apiFetch,
  canWritePurchases,
  getStoredToken,
  getStoredUser,
  type Product,
  type Purchase,
  type Supplier,
} from '@/lib/api';

type LineDraft = {
  key: string;
  productId: string;
  quantity: number;
  unitCost: number;
};

function NewPurchaseForm() {
  const router = useRouter();
  const search = useSearchParams();
  const canWrite = canWritePurchases(getStoredUser());
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [supplierId, setSupplierId] = useState(
    search.get('supplierId') || '',
  );
  const [notes, setNotes] = useState('');
  const [markOrdered, setMarkOrdered] = useState(true);
  const [lines, setLines] = useState<LineDraft[]>([
    { key: '1', productId: '', quantity: 1, unitCost: 0 },
  ]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) return;
    void Promise.all([
      apiFetch<Supplier[]>('/suppliers?activeOnly=true&limit=200', { token }),
      apiFetch<Product[]>('/products?activeOnly=true', { token }),
    ])
      .then(([s, p]) => {
        setSuppliers(s);
        setProducts(p);
        if (!supplierId && s[0]) setSupplierId(s[0].id);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Erreur'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const productMap = useMemo(
    () => Object.fromEntries(products.map((p) => [p.id, p])),
    [products],
  );

  const total = useMemo(
    () =>
      lines.reduce((sum, l) => sum + Math.max(0, l.quantity * l.unitCost), 0),
    [lines],
  );

  if (!canWrite) {
    return (
      <AppShell>
        <p className="text-sm text-red-700">Droits insuffisants.</p>
      </AppShell>
    );
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const token = getStoredToken();
    if (!token) return;
    const items = lines
      .filter((l) => l.productId && l.quantity > 0)
      .map((l) => ({
        productId: l.productId,
        quantity: l.quantity,
        unitCost: l.unitCost,
      }));
    if (!supplierId || items.length === 0) {
      setError('Fournisseur et au moins une ligne requis');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const created = await apiFetch<Purchase>('/purchases', {
        method: 'POST',
        token,
        body: JSON.stringify({
          supplierId,
          items,
          notes: notes.trim() || undefined,
          markOrdered,
        }),
      });
      router.push(`/purchases/${created.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur');
    } finally {
      setSaving(false);
    }
  }

  return (
    <AppShell>
      <h1 className="mb-6 text-2xl font-semibold">Nouvelle commande d’achat</h1>
      {error && <p className="mb-3 text-sm text-red-700">{error}</p>}
      <form onSubmit={onSubmit} className="space-y-4">
        <div className="max-w-xl space-y-3 rounded-2xl border border-[rgba(184,148,63,0.2)] bg-white/70 p-6">
          <label className="block text-sm">
            Fournisseur *
            <select
              value={supplierId}
              onChange={(e) => setSupplierId(e.target.value)}
              required
              className="mt-1 w-full rounded-xl border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2"
            >
              <option value="">Choisir…</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            Notes
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              className="mt-1 w-full rounded-xl border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2"
            />
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={markOrdered}
              onChange={(e) => setMarkOrdered(e.target.checked)}
            />
            Marquer comme commandée
          </label>
        </div>

        <div className="rounded-2xl border border-[rgba(184,148,63,0.2)] bg-white/70 p-6">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold">Lignes</h2>
            <button
              type="button"
              className="text-sm underline-offset-2 hover:underline"
              onClick={() =>
                setLines((prev) => [
                  ...prev,
                  {
                    key: String(Date.now()),
                    productId: '',
                    quantity: 1,
                    unitCost: 0,
                  },
                ])
              }
            >
              + Ligne
            </button>
          </div>
          <div className="space-y-3">
            {lines.map((line, idx) => (
              <div
                key={line.key}
                className="grid gap-2 sm:grid-cols-[1fr_90px_120px_auto]"
              >
                <select
                  value={line.productId}
                  onChange={(e) => {
                    const productId = e.target.value;
                    const p = productMap[productId];
                    setLines((prev) =>
                      prev.map((l, i) =>
                        i === idx
                          ? {
                              ...l,
                              productId,
                              unitCost: p?.costPrice ?? l.unitCost,
                            }
                          : l,
                      ),
                    );
                  }}
                  className="rounded-xl border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2 text-sm"
                  required
                >
                  <option value="">Produit…</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.sku} — {p.name}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  value={line.quantity}
                  onChange={(e) =>
                    setLines((prev) =>
                      prev.map((l, i) =>
                        i === idx
                          ? { ...l, quantity: Number(e.target.value) || 1 }
                          : l,
                      ),
                    )
                  }
                  className="rounded-xl border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2 text-sm"
                />
                <input
                  type="number"
                  min={0}
                  value={line.unitCost}
                  onChange={(e) =>
                    setLines((prev) =>
                      prev.map((l, i) =>
                        i === idx
                          ? {
                              ...l,
                              unitCost: Number(e.target.value) || 0,
                            }
                          : l,
                      ),
                    )
                  }
                  className="rounded-xl border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2 text-sm"
                  placeholder="Prix achat"
                />
                <button
                  type="button"
                  className="text-sm text-red-700"
                  onClick={() =>
                    setLines((prev) =>
                      prev.length === 1 ? prev : prev.filter((_, i) => i !== idx),
                    )
                  }
                >
                  Retirer
                </button>
              </div>
            ))}
          </div>
          <p className="mt-4 text-sm font-medium">
            Total : {formatFcfa(total)}
          </p>
        </div>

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

export default function NewPurchasePage() {
  return (
    <Suspense
      fallback={
        <AppShell>
          <p className="text-sm text-[var(--brand-muted)]">Chargement…</p>
        </AppShell>
      }
    >
      <NewPurchaseForm />
    </Suspense>
  );
}
