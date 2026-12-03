'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { FormEvent, useEffect, useState } from 'react';
import {
  formatFcfa,
  PAYMENT_METHODS,
  PAYMENT_METHOD_LABELS,
  PURCHASE_STATUS_LABELS,
} from '@eclat-plus/shared';
import { AppShell } from '@/components/AppShell';
import {
  apiFetch,
  canPayPurchases,
  canWritePurchases,
  getStoredToken,
  getStoredUser,
  type ExpenseCategory,
  type Purchase,
} from '@/lib/api';

export default function PurchaseDetailPage() {
  const params = useParams<{ id: string }>();
  const user = getStoredUser();
  const canWrite = canWritePurchases(user);
  const canPay = canPayPurchases(user);
  const [purchase, setPurchase] = useState<Purchase | null>(null);
  const [categories, setCategories] = useState<ExpenseCategory[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [payForm, setPayForm] = useState({
    amount: '',
    method: 'CASH',
    recordExpense: true,
    categoryId: '',
    description: '',
  });

  async function load() {
    const token = getStoredToken();
    if (!token || !params.id) return;
    try {
      const data = await apiFetch<Purchase>(`/purchases/${params.id}`, {
        token,
      });
      setPurchase(data);
      setError(null);
      if (canPay) {
        const cats = await apiFetch<ExpenseCategory[]>(
          '/finance/expense-categories',
          { token },
        );
        setCategories(cats);
        const achats = cats.find((c) => c.name === 'Achats');
        setPayForm((f) => ({
          ...f,
          categoryId: f.categoryId || achats?.id || cats[0]?.id || '',
          amount: f.amount || String(data.amountDue || ''),
        }));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur');
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.id]);

  async function action(
    path: string,
    body?: Record<string, unknown>,
  ) {
    const token = getStoredToken();
    if (!token || !purchase) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await apiFetch<Purchase>(
        `/purchases/${purchase.id}${path}`,
        {
          method: 'POST',
          token,
          body: JSON.stringify(body ?? {}),
        },
      );
      setPurchase(updated);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur');
    } finally {
      setBusy(false);
    }
  }

  async function onPay(e: FormEvent) {
    e.preventDefault();
    const token = getStoredToken();
    if (!token || !purchase) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await apiFetch<Purchase>(
        `/purchases/${purchase.id}/payments`,
        {
          method: 'POST',
          token,
          body: JSON.stringify({
            amount: Number(payForm.amount),
            method: payForm.method,
            recordExpense: payForm.recordExpense,
            categoryId: payForm.recordExpense
              ? payForm.categoryId
              : undefined,
            description: payForm.description || undefined,
          }),
        },
      );
      setPurchase(updated);
      setPayForm((f) => ({
        ...f,
        amount: String(updated.amountDue || ''),
        description: '',
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur');
    } finally {
      setBusy(false);
    }
  }

  if (!purchase && !error) {
    return (
      <AppShell>
        <p className="text-sm text-[var(--brand-muted)]">Chargement…</p>
      </AppShell>
    );
  }

  if (!purchase) {
    return (
      <AppShell>
        <p className="text-sm text-red-700">{error || 'Introuvable'}</p>
      </AppShell>
    );
  }

  const statusLabel =
    PURCHASE_STATUS_LABELS[
      purchase.status as keyof typeof PURCHASE_STATUS_LABELS
    ] || purchase.status;

  return (
    <AppShell>
      <div className="mb-6">
        <p className="text-sm text-[var(--brand-muted)]">
          <Link href="/purchases" className="underline-offset-2 hover:underline">
            Achats
          </Link>
        </p>
        <h1 className="text-2xl font-semibold">{purchase.number}</h1>
        <p className="mt-1 text-sm text-[var(--brand-muted)]">
          {purchase.supplier?.name} · {statusLabel}
        </p>
      </div>

      {error && (
        <p className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </p>
      )}

      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-[rgba(184,148,63,0.2)] bg-white/70 px-4 py-3">
          <p className="text-xs text-[var(--brand-muted)]">Total</p>
          <p className="text-lg font-semibold">
            {formatFcfa(purchase.totalCost)}
          </p>
        </div>
        <div className="rounded-2xl border border-[rgba(184,148,63,0.2)] bg-white/70 px-4 py-3">
          <p className="text-xs text-[var(--brand-muted)]">Payé</p>
          <p className="text-lg font-semibold">
            {formatFcfa(purchase.amountPaid)}
          </p>
        </div>
        <div className="rounded-2xl border border-[rgba(184,148,63,0.2)] bg-white/70 px-4 py-3">
          <p className="text-xs text-[var(--brand-muted)]">Reste dû</p>
          <p className="text-lg font-semibold">
            {formatFcfa(purchase.amountDue)}
          </p>
        </div>
      </div>

      {canWrite && (
        <div className="mb-6 flex flex-wrap gap-2">
          {purchase.status === 'DRAFT' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void action('/order')}
              className="rounded-xl border border-[rgba(44,36,32,0.15)] bg-white px-4 py-2 text-sm"
            >
              Marquer commandée
            </button>
          )}
          {(purchase.status === 'DRAFT' || purchase.status === 'ORDERED') && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void action('/receive', { note: 'Réception boutique' })}
              className="rounded-xl bg-[var(--brand-rose-deep)] px-4 py-2 text-sm font-medium text-white"
            >
              Réceptionner (entrée stock)
            </button>
          )}
          {(purchase.status === 'DRAFT' || purchase.status === 'ORDERED') && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void action('/cancel')}
              className="rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800"
            >
              Annuler
            </button>
          )}
        </div>
      )}

      <h2 className="mb-3 text-lg font-semibold">Lignes</h2>
      <div className="mb-8 overflow-x-auto rounded-2xl border border-[rgba(184,148,63,0.2)] bg-white/70">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b border-[rgba(44,36,32,0.08)] text-[var(--brand-muted)]">
            <tr>
              <th className="px-4 py-3 font-medium">Produit</th>
              <th className="px-4 py-3 font-medium">Qté</th>
              <th className="px-4 py-3 font-medium">Prix achat</th>
              <th className="px-4 py-3 font-medium">Ligne</th>
            </tr>
          </thead>
          <tbody>
            {(purchase.items || []).map((item) => (
              <tr
                key={item.id}
                className="border-b border-[rgba(44,36,32,0.05)] last:border-0"
              >
                <td className="px-4 py-3">
                  {item.product
                    ? `${item.product.sku} — ${item.product.name}`
                    : item.productId}
                </td>
                <td className="px-4 py-3">{item.quantity}</td>
                <td className="px-4 py-3">{formatFcfa(item.unitCost)}</td>
                <td className="px-4 py-3">{formatFcfa(item.lineTotal)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {purchase.stockMovements && purchase.stockMovements.length > 0 && (
        <>
          <h2 className="mb-3 text-lg font-semibold">Mouvements stock</h2>
          <ul className="mb-8 space-y-2 text-sm">
            {purchase.stockMovements.map((m) => (
              <li
                key={m.id}
                className="rounded-xl border border-[rgba(44,36,32,0.08)] bg-white/60 px-4 py-2"
              >
                {m.type} +{m.quantity} · stock {m.previousOnHand} → {m.newOnHand}
              </li>
            ))}
          </ul>
        </>
      )}

      {canPay && purchase.status !== 'CANCELLED' && purchase.amountDue > 0 && (
        <form
          onSubmit={onPay}
          className="mb-8 max-w-lg space-y-3 rounded-2xl border border-[rgba(184,148,63,0.2)] bg-white/70 p-6"
        >
          <h2 className="text-lg font-semibold">Paiement fournisseur</h2>
          <label className="block text-sm">
            Montant (FCFA)
            <input
              type="number"
              min={1}
              max={purchase.amountDue}
              value={payForm.amount}
              onChange={(e) =>
                setPayForm((f) => ({ ...f, amount: e.target.value }))
              }
              required
              className="mt-1 w-full rounded-xl border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2"
            />
          </label>
          <label className="block text-sm">
            Moyen
            <select
              value={payForm.method}
              onChange={(e) =>
                setPayForm((f) => ({ ...f, method: e.target.value }))
              }
              className="mt-1 w-full rounded-xl border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2"
            >
              {PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {PAYMENT_METHOD_LABELS[m]}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={payForm.recordExpense}
              onChange={(e) =>
                setPayForm((f) => ({
                  ...f,
                  recordExpense: e.target.checked,
                }))
              }
            />
            Lier une dépense « achat marchandises » (sortie caisse unique)
          </label>
          {payForm.recordExpense && (
            <label className="block text-sm">
              Catégorie
              <select
                value={payForm.categoryId}
                onChange={(e) =>
                  setPayForm((f) => ({ ...f, categoryId: e.target.value }))
                }
                className="mt-1 w-full rounded-xl border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="block text-sm">
            Libellé
            <input
              value={payForm.description}
              onChange={(e) =>
                setPayForm((f) => ({ ...f, description: e.target.value }))
              }
              className="mt-1 w-full rounded-xl border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2"
              placeholder="Acompte / solde fournisseur"
            />
          </label>
          <button
            type="submit"
            disabled={busy}
            className="rounded-xl bg-[var(--brand-rose-deep)] px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
          >
            {busy ? 'Enregistrement…' : 'Enregistrer le paiement'}
          </button>
        </form>
      )}

      {purchase.expenses && purchase.expenses.length > 0 && (
        <>
          <h2 className="mb-3 text-lg font-semibold">Dépenses liées</h2>
          <ul className="space-y-2 text-sm">
            {purchase.expenses.map((ex) => (
              <li
                key={ex.id}
                className="rounded-xl border border-[rgba(44,36,32,0.08)] bg-white/60 px-4 py-2"
              >
                {formatFcfa(ex.amount)} · {ex.category?.name || '—'} ·{' '}
                {ex.description}
              </li>
            ))}
          </ul>
        </>
      )}
    </AppShell>
  );
}
