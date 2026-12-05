'use client';

import { useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import {
  apiFetch,
  canManageCatalog,
  getStoredToken,
  getStoredUser,
  type Category,
} from '@/lib/api';

export default function CategoriesPage() {
  const [items, setItems] = useState<Category[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const canWrite = canManageCatalog(getStoredUser());

  async function load() {
    const token = getStoredToken();
    if (!token) return;
    try {
      setItems(await apiFetch<Category[]>('/categories', { token }));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur');
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function onCreate(e: React.FormEvent) {
    e.preventDefault();
    const token = getStoredToken();
    if (!token || !canWrite) return;
    setError(null);
    try {
      await apiFetch('/categories', {
        method: 'POST',
        token,
        body: JSON.stringify({ name }),
      });
      setName('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur');
    }
  }

  async function onDelete(id: string) {
    const token = getStoredToken();
    if (!token || !canWrite) return;
    if (!confirm('Supprimer cette catégorie ?')) return;
    try {
      await apiFetch(`/categories/${id}`, { method: 'DELETE', token });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur');
    }
  }

  return (
    <AppShell>
      <h1 className="mb-2 text-2xl font-semibold">Catégories</h1>
      <p className="mb-6 text-sm text-[var(--brand-muted)]">
        Organisation du catalogue cosmétiques
      </p>
      {error && <p className="mb-3 text-sm text-red-700">{error}</p>}

      {canWrite && (
        <form onSubmit={onCreate} className="mb-6 flex max-w-md gap-2">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            placeholder="Nouvelle catégorie"
            className="w-full rounded-xl border border-[rgba(44,36,32,0.12)] bg-white/80 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            className="rounded-xl bg-[var(--brand-rose-deep)] px-4 py-2 text-sm font-medium text-white"
          >
            Ajouter
          </button>
        </form>
      )}

      <ul className="max-w-lg divide-y divide-[rgba(44,36,32,0.08)] rounded-2xl border border-[rgba(184,148,63,0.2)] bg-white/70">
        {items.map((c) => (
          <li
            key={c.id}
            className="flex items-center justify-between gap-3 px-4 py-3 text-sm"
          >
            <div>
              <div className="font-medium">{c.name}</div>
              <div className="text-xs text-[var(--brand-muted)]">
                {c.slug} · {c._count?.products ?? 0} produit(s)
              </div>
            </div>
            {canWrite && (
              <button
                type="button"
                onClick={() => void onDelete(c.id)}
                className="text-xs text-red-700"
              >
                Supprimer
              </button>
            )}
          </li>
        ))}
        {items.length === 0 && (
          <li className="px-4 py-6 text-center text-[var(--brand-muted)]">
            Aucune catégorie
          </li>
        )}
      </ul>
    </AppShell>
  );
}
