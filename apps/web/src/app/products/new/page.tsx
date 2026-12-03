'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import {
  apiFetch,
  canManageCatalog,
  getStoredToken,
  getStoredUser,
  type Brand,
  type Category,
  type Product,
} from '@/lib/api';

export default function NewProductPage() {
  const router = useRouter();
  const [categories, setCategories] = useState<Category[]>([]);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!canManageCatalog(getStoredUser())) {
      router.replace('/products');
      return;
    }
    const token = getStoredToken();
    if (!token) return;
    Promise.all([
      apiFetch<Category[]>('/categories', { token }),
      apiFetch<Brand[]>('/brands', { token }),
    ])
      .then(([c, b]) => {
        setCategories(c);
        setBrands(b);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Erreur'));
  }, [router]);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const token = getStoredToken();
    if (!token) return;
    const fd = new FormData(e.currentTarget);
    setSaving(true);
    setError(null);
    try {
      const product = await apiFetch<Product>('/products', {
        method: 'POST',
        token,
        body: JSON.stringify({
          sku: String(fd.get('sku') || ''),
          name: String(fd.get('name') || ''),
          description: String(fd.get('description') || '') || undefined,
          unit: String(fd.get('unit') || 'unité'),
          salePrice: Number(fd.get('salePrice') || 0),
          costPrice: Number(fd.get('costPrice') || 0),
          lowStockThreshold: Number(fd.get('lowStockThreshold') || 5),
          categoryId: String(fd.get('categoryId') || '') || undefined,
          brandId: String(fd.get('brandId') || '') || undefined,
        }),
      });
      router.push(`/products/${product.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur');
      setSaving(false);
    }
  }

  return (
    <AppShell>
      <h1 className="mb-6 text-2xl font-semibold">Nouveau produit</h1>
      {error && <p className="mb-3 text-sm text-red-700">{error}</p>}
      <form
        onSubmit={onSubmit}
        className="max-w-xl space-y-4 rounded-2xl border border-[rgba(184,148,63,0.2)] bg-white/75 p-6"
      >
        <Field name="sku" label="SKU" required />
        <Field name="name" label="Nom" required />
        <label className="block text-sm">
          <span className="text-[var(--brand-muted)]">Description</span>
          <textarea
            name="description"
            rows={3}
            className="mt-1 w-full rounded-xl border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2"
          />
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field name="salePrice" label="Prix vente (FCFA)" type="number" required />
          <Field name="costPrice" label="Coût (FCFA)" type="number" />
          <Field name="unit" label="Unité" defaultValue="unité" />
          <Field
            name="lowStockThreshold"
            label="Seuil alerte"
            type="number"
            defaultValue="5"
          />
        </div>
        <label className="block text-sm">
          <span className="text-[var(--brand-muted)]">Catégorie</span>
          <select
            name="categoryId"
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
        <button
          type="submit"
          disabled={saving}
          className="rounded-xl bg-[var(--brand-rose-deep)] px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
        >
          {saving ? 'Enregistrement…' : 'Créer'}
        </button>
      </form>
    </AppShell>
  );
}

function Field(props: {
  name: string;
  label: string;
  type?: string;
  required?: boolean;
  defaultValue?: string;
}) {
  return (
    <label className="block text-sm">
      <span className="text-[var(--brand-muted)]">{props.label}</span>
      <input
        name={props.name}
        type={props.type || 'text'}
        required={props.required}
        defaultValue={props.defaultValue}
        className="mt-1 w-full rounded-xl border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2"
      />
    </label>
  );
}
