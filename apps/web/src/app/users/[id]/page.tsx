'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ROLE_CODES } from '@eclat-plus/shared';
import { AppShell } from '@/components/AppShell';
import {
  apiFetch,
  canManageUsers,
  getStoredToken,
  getStoredUser,
} from '@/lib/api';

type ManagedUser = {
  id: string;
  name: string;
  username: string;
  email: string | null;
  phone: string | null;
  isActive: boolean;
  roles: Array<{ code: string; name: string }>;
};

type RoleRow = { id: string; code: string; name: string };

export default function UserDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const canManage = canManageUsers(getStoredUser());
  const [user, setUser] = useState<ManagedUser | null>(null);
  const [rolesCatalog, setRolesCatalog] = useState<RoleRow[]>([]);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [roles, setRoles] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function load() {
    const token = getStoredToken();
    if (!token) return;
    const data = await apiFetch<ManagedUser>(`/users/${id}`, { token });
    setUser(data);
    setName(data.name);
    setEmail(data.email ?? '');
    setPhone(data.phone ?? '');
    setRoles(data.roles.map((r) => r.code));
  }

  useEffect(() => {
    void load().catch((e) =>
      setError(e instanceof Error ? e.message : 'Erreur'),
    );
    const token = getStoredToken();
    if (!token) return;
    apiFetch<RoleRow[]>('/users/roles', { token })
      .then(setRolesCatalog)
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  function toggleRole(code: string) {
    setRoles((prev) =>
      prev.includes(code) ? prev.filter((r) => r !== code) : [...prev, code],
    );
  }

  async function onSave(e: React.FormEvent) {
    e.preventDefault();
    if (!canManage) return;
    const token = getStoredToken();
    if (!token) return;
    setSaving(true);
    setError(null);
    try {
      await apiFetch(`/users/${id}`, {
        method: 'PATCH',
        token,
        body: JSON.stringify({
          name,
          email: email || null,
          phone: phone || null,
          roles,
          ...(password ? { password } : {}),
        }),
      });
      setPassword('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur');
    } finally {
      setSaving(false);
    }
  }

  async function onDeactivate() {
    if (!canManage || !user?.isActive) return;
    const token = getStoredToken();
    if (!token) return;
    setSaving(true);
    try {
      await apiFetch(`/users/${id}/deactivate`, { method: 'POST', token });
      router.push('/users');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur');
    } finally {
      setSaving(false);
    }
  }

  if (!user && !error) {
    return (
      <AppShell>
        <p className="text-sm text-[var(--brand-muted)]">Chargement…</p>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <Link
        href="/users"
        className="mb-4 inline-block text-sm text-[var(--brand-muted)] underline"
      >
        ← Utilisateurs
      </Link>
      <h1 className="brand-display mb-2 text-3xl font-semibold">
        {user?.name ?? 'Utilisateur'}
      </h1>
      <p className="mb-6 text-sm text-[var(--brand-muted)]">
        @{user?.username} · {user?.isActive ? 'Actif' : 'Désactivé'}
      </p>

      {!canManage ? (
        <div className="rounded-2xl border border-[rgba(184,148,63,0.2)] bg-white/70 p-5 text-sm">
          <p>Email : {user?.email || '—'}</p>
          <p>Téléphone : {user?.phone || '—'}</p>
          <p className="mt-2">
            Rôles : {user?.roles.map((r) => r.code).join(', ')}
          </p>
        </div>
      ) : (
        <form
          onSubmit={onSave}
          className="max-w-xl space-y-4 rounded-2xl border border-[rgba(184,148,63,0.2)] bg-white/75 p-5"
        >
          <label className="block text-sm">
            <span className="mb-1 block text-[var(--brand-muted)]">Nom</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              className="w-full rounded-xl border border-[rgba(44,36,32,0.12)] bg-white/90 px-3 py-2"
            />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-[var(--brand-muted)]">Email</span>
            <input
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-xl border border-[rgba(44,36,32,0.12)] bg-white/90 px-3 py-2"
            />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-[var(--brand-muted)]">
              Téléphone
            </span>
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full rounded-xl border border-[rgba(44,36,32,0.12)] bg-white/90 px-3 py-2"
            />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-[var(--brand-muted)]">
              Nouveau mot de passe (optionnel)
            </span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-xl border border-[rgba(44,36,32,0.12)] bg-white/90 px-3 py-2"
            />
          </label>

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
          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-[var(--brand-rose-deep)] px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
            >
              Enregistrer
            </button>
            {user?.isActive && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void onDeactivate()}
                className="rounded-xl border border-[rgba(44,36,32,0.2)] bg-white px-4 py-2 text-sm"
              >
                Désactiver
              </button>
            )}
          </div>
        </form>
      )}
      {error && !canManage && (
        <p className="mt-3 text-sm text-red-700">{error}</p>
      )}
    </AppShell>
  );
}
