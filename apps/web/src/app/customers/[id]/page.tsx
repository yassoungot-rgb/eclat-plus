'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { FormEvent, useEffect, useState } from 'react';
import { formatFcfa } from '@eclat-plus/shared';
import { AppShell } from '@/components/AppShell';
import {
  apiFetch,
  canWriteCustomers,
  getStoredToken,
  getStoredUser,
  type Customer,
  type Order,
} from '@/lib/api';

type CustomerDetail = Customer & {
  orders?: Array<
    Pick<
      Order,
      'id' | 'number' | 'status' | 'paymentStatus' | 'total' | 'source' | 'createdAt'
    >
  >;
};

export default function CustomerDetailPage() {
  const params = useParams<{ id: string }>();
  const canWrite = canWriteCustomers(getStoredUser());
  const [customer, setCustomer] = useState<CustomerDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function load() {
    const token = getStoredToken();
    if (!token || !params.id) return;
    try {
      const data = await apiFetch<CustomerDetail>(`/customers/${params.id}`, {
        token,
      });
      setCustomer(data);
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
    if (!customer || !canWrite) return;
    const token = getStoredToken();
    if (!token) return;
    const fd = new FormData(e.currentTarget);
    setSaving(true);
    setError(null);
    try {
      const updated = await apiFetch<CustomerDetail>(
        `/customers/${customer.id}`,
        {
          method: 'PATCH',
          token,
          body: JSON.stringify({
            name: String(fd.get('name') || '').trim(),
            phone: String(fd.get('phone') || '').trim() || null,
            phone2: String(fd.get('phone2') || '').trim() || null,
            email: String(fd.get('email') || '').trim() || null,
            address: String(fd.get('address') || '').trim() || null,
            city: String(fd.get('city') || '').trim() || null,
            notes: String(fd.get('notes') || '').trim() || null,
          }),
        },
      );
      setCustomer({ ...customer, ...updated });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur');
    } finally {
      setSaving(false);
    }
  }

  if (!customer && !error) {
    return (
      <AppShell>
        <p className="text-sm text-[var(--brand-muted)]">Chargement…</p>
      </AppShell>
    );
  }

  if (!customer) {
    return (
      <AppShell>
        <p className="text-sm text-red-700">{error}</p>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="mb-6">
        <Link
          href="/customers"
          className="text-sm text-[var(--brand-muted)] hover:underline"
        >
          ← Clients
        </Link>
        <h1 className="mt-2 text-2xl font-semibold">{customer.name}</h1>
      </div>

      <form
        onSubmit={onSave}
        className="mb-8 max-w-xl space-y-3 rounded-2xl border border-[rgba(184,148,63,0.2)] bg-white/70 p-6"
      >
        {[
          ['name', 'Nom', customer.name],
          ['phone', 'Téléphone', customer.phone || ''],
          ['phone2', 'Téléphone 2', customer.phone2 || ''],
          ['email', 'Email', customer.email || ''],
          ['city', 'Ville', customer.city || ''],
          ['address', 'Adresse', customer.address || ''],
        ].map(([name, label, value]) => (
          <label key={name} className="block text-sm">
            <span className="mb-1 block text-[var(--brand-muted)]">{label}</span>
            <input
              name={name}
              defaultValue={value}
              disabled={!canWrite}
              className="w-full rounded-xl border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2 disabled:opacity-70"
            />
          </label>
        ))}
        <label className="block text-sm">
          <span className="mb-1 block text-[var(--brand-muted)]">Notes</span>
          <textarea
            name="notes"
            defaultValue={customer.notes || ''}
            disabled={!canWrite}
            rows={3}
            className="w-full rounded-xl border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2 disabled:opacity-70"
          />
        </label>
        {error && <p className="text-sm text-red-700">{error}</p>}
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

      <h2 className="mb-3 text-lg font-semibold">Commandes récentes</h2>
      <div className="overflow-x-auto rounded-2xl border border-[rgba(184,148,63,0.2)] bg-white/70">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b border-[rgba(44,36,32,0.08)] text-[var(--brand-muted)]">
            <tr>
              <th className="px-4 py-3 font-medium">N°</th>
              <th className="px-4 py-3 font-medium">Statut</th>
              <th className="px-4 py-3 font-medium">Total</th>
              <th className="px-4 py-3 font-medium">Source</th>
            </tr>
          </thead>
          <tbody>
            {(customer.orders || []).map((o) => (
              <tr
                key={o.id}
                className="border-b border-[rgba(44,36,32,0.05)] last:border-0"
              >
                <td className="px-4 py-3">
                  <Link
                    href={`/orders/${o.id}`}
                    className="font-medium hover:underline"
                  >
                    {o.number}
                  </Link>
                </td>
                <td className="px-4 py-3">{o.status}</td>
                <td className="px-4 py-3">{formatFcfa(o.total)}</td>
                <td className="px-4 py-3">{o.source}</td>
              </tr>
            ))}
            {(customer.orders || []).length === 0 && (
              <tr>
                <td
                  colSpan={4}
                  className="px-4 py-6 text-center text-[var(--brand-muted)]"
                >
                  Aucune commande
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </AppShell>
  );
}
