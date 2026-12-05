'use client';

import { useEffect, useState } from 'react';
import {
  formatFcfa,
  PAYMENT_METHODS,
  PAYMENT_METHOD_LABELS,
} from '@eclat-plus/shared';
import { AppShell } from '@/components/AppShell';
import {
  apiFetch,
  canWriteFinance,
  getStoredToken,
  getStoredUser,
  type Expense,
  type ExpenseCategory,
} from '@/lib/api';

export default function ExpensesPage() {
  const user = getStoredUser();
  const canWrite = canWriteFinance(user);
  const [items, setItems] = useState<Expense[]>([]);
  const [categories, setCategories] = useState<ExpenseCategory[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    categoryId: '',
    amount: '',
    method: 'CASH',
    description: '',
    receiptUrl: '',
  });

  async function load() {
    const token = getStoredToken();
    if (!token) return;
    try {
      const [ex, cats] = await Promise.all([
        apiFetch<Expense[]>('/finance/expenses', { token }),
        apiFetch<ExpenseCategory[]>('/finance/expense-categories', { token }),
      ]);
      setItems(ex);
      setCategories(cats);
      setForm((f) => ({
        ...f,
        categoryId: f.categoryId || cats[0]?.id || '',
      }));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur');
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const token = getStoredToken();
    if (!token) return;
    setBusy(true);
    try {
      await apiFetch('/finance/expenses', {
        method: 'POST',
        token,
        body: JSON.stringify({
          categoryId: form.categoryId,
          amount: Number(form.amount),
          method: form.method,
          description: form.description,
          receiptUrl: form.receiptUrl || undefined,
        }),
      });
      setForm((f) => ({
        ...f,
        amount: '',
        description: '',
        receiptUrl: '',
      }));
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
        <h1 className="brand-display text-3xl font-bold">Dépenses</h1>
        <p className="mt-1 text-sm text-[var(--brand-muted)]">
          Catégories boutique + pièce justificative optionnelle
        </p>
      </header>

      {error && (
        <p className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </p>
      )}

      {canWrite && (
        <form
          onSubmit={(e) => void submit(e)}
          className="mb-8 grid gap-3 rounded-2xl border border-[rgba(184,148,63,0.2)] bg-white/75 p-5 sm:grid-cols-2"
        >
          <label className="text-sm">
            Catégorie
            <select
              value={form.categoryId}
              onChange={(e) =>
                setForm((f) => ({ ...f, categoryId: e.target.value }))
              }
              className="mt-1 block w-full rounded-lg border border-[rgba(44,36,32,0.15)] bg-white px-3 py-2"
              required
            >
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            Montant (FCFA)
            <input
              type="number"
              min={1}
              required
              value={form.amount}
              onChange={(e) =>
                setForm((f) => ({ ...f, amount: e.target.value }))
              }
              className="mt-1 block w-full rounded-lg border border-[rgba(44,36,32,0.15)] bg-white px-3 py-2"
            />
          </label>
          <label className="text-sm">
            Moyen
            <select
              value={form.method}
              onChange={(e) =>
                setForm((f) => ({ ...f, method: e.target.value }))
              }
              className="mt-1 block w-full rounded-lg border border-[rgba(44,36,32,0.15)] bg-white px-3 py-2"
            >
              {PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {PAYMENT_METHOD_LABELS[m]}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            Pièce (URL / chemin)
            <input
              value={form.receiptUrl}
              onChange={(e) =>
                setForm((f) => ({ ...f, receiptUrl: e.target.value }))
              }
              className="mt-1 block w-full rounded-lg border border-[rgba(44,36,32,0.15)] bg-white px-3 py-2"
              placeholder="optionnel"
            />
          </label>
          <label className="text-sm sm:col-span-2">
            Description
            <input
              required
              minLength={2}
              value={form.description}
              onChange={(e) =>
                setForm((f) => ({ ...f, description: e.target.value }))
              }
              className="mt-1 block w-full rounded-lg border border-[rgba(44,36,32,0.15)] bg-white px-3 py-2"
            />
          </label>
          <button
            type="submit"
            disabled={busy}
            className="rounded-xl bg-[var(--brand-rose-deep)] px-4 py-2 text-sm font-medium text-white sm:col-span-2 sm:w-fit disabled:opacity-60"
          >
            Enregistrer la dépense
          </button>
        </form>
      )}

      <ul className="space-y-2">
        {items.map((ex) => (
          <li
            key={ex.id}
            className="rounded-xl border border-[rgba(44,36,32,0.08)] bg-white/70 px-4 py-3 text-sm"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="font-medium">
                {ex.category?.name || '—'} · {formatFcfa(ex.amount)}
              </span>
              <span className="text-[var(--brand-muted)]">
                {PAYMENT_METHOD_LABELS[
                  ex.method as keyof typeof PAYMENT_METHOD_LABELS
                ] || ex.method}{' '}
                · {new Date(ex.spentAt).toLocaleString('fr-FR')}
              </span>
            </div>
            <p className="mt-1 text-[var(--brand-muted)]">{ex.description}</p>
            {ex.receiptUrl && (
              <p className="mt-1 text-xs">
                Pièce :{' '}
                <a
                  href={ex.receiptUrl}
                  className="underline"
                  target="_blank"
                  rel="noreferrer"
                >
                  {ex.receiptUrl}
                </a>
              </p>
            )}
          </li>
        ))}
        {items.length === 0 && (
          <li className="text-sm text-[var(--brand-muted)]">
            Aucune dépense pour l’instant.
          </li>
        )}
      </ul>
    </AppShell>
  );
}
