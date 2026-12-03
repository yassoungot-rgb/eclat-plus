'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ROLE_CODES } from '@eclat-plus/shared';
import { AppShell } from '@/components/AppShell';
import {
  apiFetch,
  canManageUsers,
  getStoredToken,
  getStoredUser,
} from '@/lib/api';

type RoleRow = { id: string; code: string; name: string };

export default function NewUserPage() {
  const router = useRouter();
  const canManage = canManageUsers(getStoredUser());
  const [rolesCatalog, setRolesCatalog] = useState<RoleRow[]>([]);
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [roles, setRoles] = useState<string[]>(['SALES_AGENT']);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!canManage) {
      router.replace('/users');
      return;
    }
    const token = getStoredToken();
    if (!token) return;
    apiFetch<RoleRow[]>('/users/roles', { token })
      .then(setRolesCatalog)
      .catch(() =>
        setRolesCatalog(
          ROLE_CODES.map((code) => ({ id: code, code, name: code })),
        ),
      );
  }, [canManage, router]);

  function toggleRole(code: string) {
    setRoles((prev) =>
      prev.includes(code) ? prev.filter((r) => r !== code) : [...prev, code],
    );
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const token = getStoredToken();
    if (!token) return;
    if (roles.length === 0) {
      setError('Sélectionnez au moins un rôle');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const created = await apiFetch<{ id: string }>('/users', {
        method: 'POST',
        token,
        body: JSON.stringify({
          name,
          username,
          password,
          email: email || undefined,
          phone: phone || undefined,
          roles,
        }),
      });
      router.push(`/users/${created.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur');
    } finally {
      setSaving(false);
    }
  }

  if (!canManage) return null;

  return (
    <AppShell>
      <Link
        href="/users"
        className="mb-4 inline-block text-sm text-[var(--brand-muted)] underline"
      >
        ← Utilisateurs
      </Link>
      <h1 className="brand-display mb-6 text-3xl font-semibold">
        Nouvel utilisateur
      </h1>
      <form
        onSubmit={onSubmit}
        className="max-w-xl space-y-4 rounded-2xl border border-[rgba(184,148,63,0.2)] bg-white/75 p-5"
      >
        <Field label="Nom" value={name} onChange={setName} required />
        <Field
          label="Identifiant"
          value={username}
          onChange={setUsername}
          required
        />
        <Field
          label="Mot de passe (min. 8)"
          value={password}
          onChange={setPassword}
          type="password"
          required
        />
        <Field label="Email" value={email} onChange={setEmail} type="email" />
        <Field label="Téléphone" value={phone} onChange={setPhone} />

        <fieldset>
          <legend className="mb-2 text-sm text-[var(--brand-muted)]">
            Rôles
          </legend>
          <div className="flex flex-wrap gap-2">
            {(rolesCatalog.length
              ? rolesCatalog
              : ROLE_CODES.map((code) => ({ id: code, code, name: code }))
            ).map((r) => (
              <label
                key={r.code}
                className={`cursor-pointer rounded-lg border px-3 py-1.5 text-sm ${
                  roles.includes(r.code)
                    ? 'border-[var(--brand-gold)] bg-[rgba(184,148,63,0.12)]'
                    : 'border-[rgba(44,36,32,0.12)] bg-white'
                }`}
              >
                <input
                  type="checkbox"
                  className="mr-2"
                  checked={roles.includes(r.code)}
                  onChange={() => toggleRole(r.code)}
                />
                {r.name}
              </label>
            ))}
          </div>
        </fieldset>

        {error && <p className="text-sm text-red-700">{error}</p>}
        <button
          type="submit"
          disabled={saving}
          className="rounded-xl bg-[var(--brand-rose-deep)] px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
        >
          {saving ? 'Création…' : 'Créer'}
        </button>
      </form>
    </AppShell>
  );
}

function Field({
  label,
  value,
  onChange,
  type = 'text',
  required,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  required?: boolean;
}) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block text-[var(--brand-muted)]">{label}</span>
      <input
        type={type}
        required={required}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-xl border border-[rgba(44,36,32,0.12)] bg-white/90 px-3 py-2"
      />
    </label>
  );
}
