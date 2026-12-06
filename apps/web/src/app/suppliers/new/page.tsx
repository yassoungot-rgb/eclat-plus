'use client';

import { useRouter } from 'next/navigation';
import { FormEvent, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import {
  apiFetch,
  canWriteSuppliers,
  getStoredToken,
  getStoredUser,
  type Supplier,
} from '@/lib/api';

export default function NewSupplierPage() {
  const router = useRouter();
  const canWrite = canWriteSuppliers(getStoredUser());
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  if (!canWrite) {
    return (
      <AppShell>
        <p className="text-sm text-red-700">Droits insuffisants.</p>
      </AppShell>
    );
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const token = getStoredToken();
    if (!token) return;
    const fd = new FormData(e.currentTarget);
    setSaving(true);
    setError(null);
    try {
      const created = await apiFetch<Supplier>('/suppliers', {
        method: 'POST',
        token,
        body: JSON.stringify({
          name: String(fd.get('name') || '').trim(),
          phone: String(fd.get('phone') || '').trim() || undefined,
          email: String(fd.get('email') || '').trim() || undefined,
          address: String(fd.get('address') || '').trim() || undefined,
          notes: String(fd.get('notes') || '').trim() || undefined,
        }),
      });
      router.push(`/suppliers/${created.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur');
    } finally {
      setSaving(false);
    }
  }

  return (
    <AppShell>
      <h1 className="mb-6 text-2xl font-semibold">Nouveau fournisseur</h1>
      {error && <p className="mb-3 text-sm text-red-700">{error}</p>}
      <form
        onSubmit={onSubmit}
        className="max-w-lg space-y-4 rounded-2xl border border-[rgba(184,148,63,0.2)] bg-white/70 p-6"
      >
        <label className="block text-sm">
          Nom *
          <input
            name="name"
            required
            className="mt-1 w-full rounded-xl border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2"
          />
        </label>
        <label className="block text-sm">
          Téléphone
          <input
            name="phone"
            className="mt-1 w-full rounded-xl border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2"
          />
        </label>
        <label className="block text-sm">
          Email
          <input
            name="email"
            type="email"
            className="mt-1 w-full rounded-xl border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2"
          />
        </label>
        <label className="block text-sm">
          Adresse
          <input
            name="address"
            className="mt-1 w-full rounded-xl border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2"
          />
        </label>
        <label className="block text-sm">
          Notes
          <textarea
            name="notes"
            rows={3}
            className="mt-1 w-full rounded-xl border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2"
          />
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
