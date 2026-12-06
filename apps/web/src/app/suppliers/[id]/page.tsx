'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { FormEvent, useEffect, useState } from 'react';
import { formatFcfa, PURCHASE_STATUS_LABELS } from '@eclat-plus/shared';
import { AppShell } from '@/components/AppShell';
import {
  apiFetch,
  canWriteSuppliers,
  getStoredToken,
  getStoredUser,
  type Purchase,
  type Supplier,
} from '@/lib/api';

type SupplierDetail = Supplier & {
  purchases?: Array<
    Purchase & { amountDue: number }
  >;
};

export default function SupplierDetailPage() {
  const params = useParams<{ id: string }>();
  const canWrite = canWriteSuppliers(getStoredUser());
  const [supplier, setSupplier] = useState<SupplierDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function load() {
    const token = getStoredToken();
    if (!token || !params.id) return;
    try {
      const data = await apiFetch<SupplierDetail>(`/suppliers/${params.id}`, {
        token,
      });
      setSupplier(data);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur');
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.id]);

  async function onSave(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!supplier || !canWrite) return;
    const token = getStoredToken();
    if (!token) return;
    const fd = new FormData(e.currentTarget);
    setSaving(true);
    setError(null);
    try {
      const updated = await apiFetch<Supplier>(`/suppliers/${supplier.id}`, {
        method: 'PATCH',
        token,
        body: JSON.stringify({
          name: String(fd.get('name') || '').trim(),
          phone: String(fd.get('phone') || '').trim() || null,
          email: String(fd.get('email') || '').trim() || null,
          address: String(fd.get('address') || '').trim() || null,
          notes: String(fd.get('notes') || '').trim() || null,
          isActive: fd.get('isActive') === 'on',
        }),
      });
      setSupplier({ ...supplier, ...updated });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur');
    } finally {
      setSaving(false);
    }
  }

  if (!supplier && !error) {
    return (
      <AppShell>
        <p className="text-sm text-[var(--brand-muted)]">Chargement…</p>
      </AppShell>
    );
  }

  if (!supplier) {
    return (
      <AppShell>
        <p className="text-sm text-red-700">{error || 'Introuvable'}</p>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-[var(--brand-muted)]">
            <Link href="/suppliers" className="underline-offset-2 hover:underline">
              Fournisseurs
            </Link>
          </p>
          <h1 className="text-2xl font-semibold">{supplier.name}</h1>
          <p className="mt-1 text-sm text-[var(--brand-muted)]">
            Dette ouverte : {formatFcfa(supplier.debtTotal ?? 0)}
          </p>
        </div>
        <Link
          href={`/purchases/new?supplierId=${supplier.id}`}
          className="rounded-xl bg-[var(--brand-rose-deep)] px-4 py-2 text-sm font-medium text-white"
        >
          Nouvel achat
        </Link>
      </div>

      {error && <p className="mb-3 text-sm text-red-700">{error}</p>}

      <form
        onSubmit={onSave}
        className="mb-8 max-w-lg space-y-3 rounded-2xl border border-[rgba(184,148,63,0.2)] bg-white/70 p-6"
      >
        <label className="block text-sm">
          Nom
          <input
            name="name"
            defaultValue={supplier.name}
            disabled={!canWrite}
            required
            className="mt-1 w-full rounded-xl border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2 disabled:opacity-70"
          />
        </label>
        <label className="block text-sm">
          Téléphone
          <input
            name="phone"
            defaultValue={supplier.phone || ''}
            disabled={!canWrite}
            className="mt-1 w-full rounded-xl border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2 disabled:opacity-70"
          />
        </label>
        <label className="block text-sm">
          Email
          <input
            name="email"
            defaultValue={supplier.email || ''}
            disabled={!canWrite}
            className="mt-1 w-full rounded-xl border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2 disabled:opacity-70"
          />
        </label>
        <label className="block text-sm">
          Adresse
          <input
            name="address"
            defaultValue={supplier.address || ''}
            disabled={!canWrite}
            className="mt-1 w-full rounded-xl border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2 disabled:opacity-70"
          />
        </label>
        <label className="block text-sm">
          Notes
          <textarea
            name="notes"
            defaultValue={supplier.notes || ''}
            disabled={!canWrite}
            rows={3}
            className="mt-1 w-full rounded-xl border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2 disabled:opacity-70"
          />
        </label>
        {canWrite && (
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              name="isActive"
              defaultChecked={supplier.isActive}
            />
            Actif
          </label>
        )}
        {canWrite && (
          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-[var(--brand-rose-deep)] px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
          >
            {saving ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        )}
      </form>

      <h2 className="mb-3 text-lg font-semibold">Historique d’approvisionnements</h2>
      <div className="overflow-x-auto rounded-2xl border border-[rgba(184,148,63,0.2)] bg-white/70">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b border-[rgba(44,36,32,0.08)] text-[var(--brand-muted)]">
            <tr>
              <th className="px-4 py-3 font-medium">N°</th>
              <th className="px-4 py-3 font-medium">Statut</th>
              <th className="px-4 py-3 font-medium">Total</th>
              <th className="px-4 py-3 font-medium">Dû</th>
              <th className="px-4 py-3 font-medium">Date</th>
            </tr>
          </thead>
          <tbody>
            {(supplier.purchases || []).map((p) => (
              <tr
                key={p.id}
                className="border-b border-[rgba(44,36,32,0.05)] last:border-0"
              >
                <td className="px-4 py-3">
                  <Link
                    href={`/purchases/${p.id}`}
                    className="font-medium underline-offset-2 hover:underline"
                  >
                    {p.number}
                  </Link>
                </td>
                <td className="px-4 py-3">
                  {PURCHASE_STATUS_LABELS[
                    p.status as keyof typeof PURCHASE_STATUS_LABELS
                  ] || p.status}
                </td>
                <td className="px-4 py-3">{formatFcfa(p.totalCost)}</td>
                <td className="px-4 py-3">{formatFcfa(p.amountDue)}</td>
                <td className="px-4 py-3">
                  {new Date(p.createdAt).toLocaleDateString('fr-FR')}
                </td>
              </tr>
            ))}
            {(supplier.purchases || []).length === 0 && (
              <tr>
                <td
                  colSpan={5}
                  className="px-4 py-6 text-center text-[var(--brand-muted)]"
                >
                  Aucun achat
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </AppShell>
  );
}
