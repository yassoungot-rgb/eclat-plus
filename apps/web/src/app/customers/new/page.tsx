'use client';

import { useRouter } from 'next/navigation';
import { FormEvent, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import {
  apiFetch,
  canWriteCustomers,
  getStoredToken,
  getStoredUser,
} from '@/lib/api';

export default function NewCustomerPage() {
  const router = useRouter();
  const canWrite = canWriteCustomers(getStoredUser());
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
      const created = await apiFetch<{ id: string }>('/customers', {
        method: 'POST',
        token,
        body: JSON.stringify({
          name: String(fd.get('name') || '').trim(),
          phone: String(fd.get('phone') || '').trim() || undefined,
          phone2: String(fd.get('phone2') || '').trim() || undefined,
          email: String(fd.get('email') || '').trim() || undefined,
          address: String(fd.get('address') || '').trim() || undefined,
          city: String(fd.get('city') || '').trim() || undefined,
          notes: String(fd.get('notes') || '').trim() || undefined,
        }),
      });
      router.push(`/customers/${created.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur');
    } finally {
      setSaving(false);
    }
  }

  return (
    <AppShell>
      <h1 className="mb-6 text-2xl font-semibold">Nouveau client</h1>
      <form
        onSubmit={onSubmit}
        className="max-w-xl space-y-4 rounded-2xl border border-[rgba(184,148,63,0.2)] bg-white/70 p-6"
      >
        <Field name="name" label="Nom" required />
        <Field name="phone" label="Téléphone" placeholder="0707…" />
        <Field name="phone2" label="Téléphone 2" />
        <Field name="email" label="Email" type="email" />
        <Field name="city" label="Commune / ville" placeholder="Cocody" />
        <Field name="address" label="Adresse" />
        <label className="block text-sm">
          <span className="mb-1 block text-[var(--brand-muted)]">Notes</span>
          <textarea
            name="notes"
            rows={3}
            className="w-full rounded-xl border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2"
          />
        </label>
        {error && <p className="text-sm text-red-700">{error}</p>}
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

function Field({
  name,
  label,
  required,
  type = 'text',
  placeholder,
}: {
  name: string;
  label: string;
  required?: boolean;
  type?: string;
  placeholder?: string;
}) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block text-[var(--brand-muted)]">{label}</span>
      <input
        name={name}
        type={type}
        required={required}
        placeholder={placeholder}
        className="w-full rounded-xl border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2"
      />
    </label>
  );
}
