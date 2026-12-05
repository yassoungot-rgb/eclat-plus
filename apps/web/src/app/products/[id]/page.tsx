'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { formatFcfa } from '@eclat-plus/shared';
import { AppShell } from '@/components/AppShell';
import {
  apiFetch,
  canAdjustStock,
  canManageCatalog,
  getStoredToken,
  getStoredUser,
  type Brand,
  type Category,
  type Product,
  type StockMovement,
} from '@/lib/api';

export default function ProductDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const id = params.id;
  const [product, setProduct] = useState<Product | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const user = getStoredUser();
  const canWrite = canManageCatalog(user);
  const canStock = canAdjustStock(user);

  const reload = useCallback(async () => {
    const token = getStoredToken();
    if (!token) return;
    const [p, mov] = await Promise.all([
      apiFetch<Product>(`/products/${id}`, { token }),
      apiFetch<StockMovement[]>(`/stock/movements?productId=${id}&limit=20`, {
        token,
      }),
    ]);
    setProduct(p);
    setMovements(mov);
  }, [id]);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) return;
    Promise.all([
      reload(),
      apiFetch<Category[]>('/categories', { token }).then(setCategories),
      apiFetch<Brand[]>('/brands', { token }).then(setBrands),
    ]).catch((e) => setError(e instanceof Error ? e.message : 'Erreur'));
  }, [reload]);

  async function onSave(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!canWrite || !product) return;
    const token = getStoredToken();
    if (!token) return;
    const fd = new FormData(e.currentTarget);
    setError(null);
    setMessage(null);
    try {
      const updated = await apiFetch<Product>(`/products/${product.id}`, {
        method: 'PATCH',
        token,
        body: JSON.stringify({
          name: String(fd.get('name') || ''),
          description: String(fd.get('description') || '') || undefined,
          unit: String(fd.get('unit') || 'unité'),
          salePrice: Number(fd.get('salePrice') || 0),
          costPrice: Number(fd.get('costPrice') || 0),
          lowStockThreshold: Number(fd.get('lowStockThreshold') || 5),
          categoryId: String(fd.get('categoryId') || '') || null,
          brandId: String(fd.get('brandId') || '') || null,
          isActive: fd.get('isActive') === 'on',
        }),
      });
      setProduct(updated);
      setMessage('Produit enregistré');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur');
    }
  }

  async function onMovement(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!canStock || !product) return;
    const token = getStoredToken();
    if (!token) return;
    const fd = new FormData(e.currentTarget);
    const type = String(fd.get('type') || 'IN');
    setError(null);
    setMessage(null);
    try {
      const body: Record<string, unknown> = {
        productId: product.id,
        type,
        note: String(fd.get('note') || '') || undefined,
      };
      if (type === 'ADJUSTMENT') {
        body.targetOnHand = Number(fd.get('quantity') || 0);
      } else {
        body.quantity = Number(fd.get('quantity') || 0);
      }
      await apiFetch('/stock/movements', {
        method: 'POST',
        token,
        body: JSON.stringify(body),
      });
      await reload();
      setMessage('Mouvement enregistré');
      e.currentTarget.reset();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur');
    }
  }

  async function onDeactivate() {
    if (!canWrite || !product) return;
    const token = getStoredToken();
    if (!token) return;
    if (!confirm('Désactiver ce produit ?')) return;
    try {
      await apiFetch(`/products/${product.id}`, { method: 'DELETE', token });
      router.push('/products');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur');
    }
  }

  if (!product) {
    return (
      <AppShell>
        <p className="text-sm text-[var(--brand-muted)]">
          {error || 'Chargement…'}
        </p>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="mb-6">
        <Link href="/products" className="text-sm text-[var(--brand-muted)]">
          ← Produits
        </Link>
        <h1 className="mt-2 text-2xl font-semibold">{product.name}</h1>
        <p className="font-mono text-sm text-[var(--brand-muted)]">
          {product.sku}
        </p>
      </div>

      {error && <p className="mb-3 text-sm text-red-700">{error}</p>}
      {message && <p className="mb-3 text-sm text-emerald-800">{message}</p>}

      <div className="mb-6 grid gap-3 sm:grid-cols-4">
        <Stat label="Physique" value={String(product.quantityOnHand)} />
        <Stat label="Réservé" value={String(product.quantityReserved)} />
        <Stat label="Disponible" value={String(product.quantityAvailable)} />
        <Stat
          label="Alerte"
          value={
            product.isOutOfStock
              ? 'Rupture'
              : product.isLowStock
                ? 'Sous seuil'
                : 'OK'
          }
        />
      </div>

      {canWrite && (
        <form
          onSubmit={onSave}
          className="mb-8 max-w-2xl space-y-4 rounded-2xl border border-[rgba(184,148,63,0.2)] bg-white/75 p-6"
        >
          <h2 className="font-semibold">Fiche produit</h2>
          <label className="block text-sm">
            <span className="text-[var(--brand-muted)]">Nom</span>
            <input
              name="name"
              defaultValue={product.name}
              required
              className="mt-1 w-full rounded-xl border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2"
            />
          </label>
          <label className="block text-sm">
            <span className="text-[var(--brand-muted)]">Description</span>
            <textarea
              name="description"
              defaultValue={product.description || ''}
              rows={3}
              className="mt-1 w-full rounded-xl border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2"
            />
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm">
              <span className="text-[var(--brand-muted)]">Prix vente</span>
              <input
                name="salePrice"
                type="number"
                defaultValue={product.salePrice}
                className="mt-1 w-full rounded-xl border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2"
              />
            </label>
            <label className="block text-sm">
              <span className="text-[var(--brand-muted)]">Coût</span>
              <input
                name="costPrice"
                type="number"
                defaultValue={product.costPrice}
                className="mt-1 w-full rounded-xl border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2"
              />
            </label>
            <label className="block text-sm">
              <span className="text-[var(--brand-muted)]">Unité</span>
              <input
                name="unit"
                defaultValue={product.unit}
                className="mt-1 w-full rounded-xl border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2"
              />
            </label>
            <label className="block text-sm">
              <span className="text-[var(--brand-muted)]">Seuil alerte</span>
              <input
                name="lowStockThreshold"
                type="number"
                defaultValue={product.lowStockThreshold}
                className="mt-1 w-full rounded-xl border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2"
              />
            </label>
          </div>
          <label className="block text-sm">
            <span className="text-[var(--brand-muted)]">Catégorie</span>
            <select
              name="categoryId"
              defaultValue={product.categoryId || ''}
              className="mt-1 w-full rounded-xl border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2"
            >
              <option value="">—</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            <span className="text-[var(--brand-muted)]">Marque</span>
            <select
              name="brandId"
              defaultValue={product.brandId || ''}
              className="mt-1 w-full rounded-xl border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2"
            >
              <option value="">—</option>
              {brands.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              name="isActive"
              defaultChecked={product.isActive}
            />
            Actif
          </label>
          <div className="flex flex-wrap gap-3">
            <button
              type="submit"
              className="rounded-xl bg-[var(--brand-rose-deep)] px-4 py-2 text-sm font-medium text-white"
            >
              Enregistrer
            </button>
            <button
              type="button"
              onClick={onDeactivate}
              className="rounded-xl border border-red-200 px-4 py-2 text-sm text-red-700"
            >
              Désactiver
            </button>
          </div>
          <p className="text-xs text-[var(--brand-muted)]">
            Prix actuel affiché : {formatFcfa(product.salePrice)}
          </p>
        </form>
      )}

      {canStock && (
        <form
          onSubmit={onMovement}
          className="mb-8 max-w-xl space-y-3 rounded-2xl border border-[rgba(184,148,63,0.2)] bg-white/75 p-6"
        >
          <h2 className="font-semibold">Mouvement de stock</h2>
          <label className="block text-sm">
            <span className="text-[var(--brand-muted)]">Type</span>
            <select
              name="type"
              className="mt-1 w-full rounded-xl border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2"
            >
              <option value="IN">Entrée (IN)</option>
              <option value="OUT">Sortie (OUT)</option>
              <option value="ADJUSTMENT">Ajustement → quantité cible</option>
              <option value="DAMAGED">Endommagé (DAMAGED → OUT)</option>
              <option value="EXPIRED">Périmé (EXPIRED → OUT)</option>
            </select>
          </label>
          <label className="block text-sm">
            <span className="text-[var(--brand-muted)]">
              Quantité (ou cible pour ADJUSTMENT)
            </span>
            <input
              name="quantity"
              type="number"
              min={0}
              required
              className="mt-1 w-full rounded-xl border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2"
            />
          </label>
          <label className="block text-sm">
            <span className="text-[var(--brand-muted)]">Note</span>
            <input
              name="note"
              className="mt-1 w-full rounded-xl border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2"
            />
          </label>
          <button
            type="submit"
            className="rounded-xl bg-[var(--brand-ink)] px-4 py-2 text-sm font-medium text-white"
          >
            Enregistrer le mouvement
          </button>
        </form>
      )}

      <section className="rounded-2xl border border-[rgba(184,148,63,0.2)] bg-white/70 p-4">
        <h2 className="mb-3 font-semibold">Derniers mouvements</h2>
        <ul className="space-y-2 text-sm">
          {movements.map((m) => (
            <li
              key={m.id}
              className="flex flex-wrap justify-between gap-2 border-b border-[rgba(44,36,32,0.06)] pb-2 last:border-0"
            >
              <span>
                <strong>{m.type}</strong> × {m.quantity} — {m.previousOnHand} →{' '}
                {m.newOnHand}
                {m.note ? ` · ${m.note}` : ''}
              </span>
              <span className="text-xs text-[var(--brand-muted)]">
                {new Date(m.createdAt).toLocaleString('fr-FR')}
              </span>
            </li>
          ))}
          {movements.length === 0 && (
            <li className="text-[var(--brand-muted)]">Aucun mouvement</li>
          )}
        </ul>
      </section>
    </AppShell>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-[rgba(44,36,32,0.08)] bg-white/70 px-4 py-3">
      <div className="text-xs text-[var(--brand-muted)]">{label}</div>
      <div className="mt-1 text-lg font-semibold">{value}</div>
    </div>
  );
}
