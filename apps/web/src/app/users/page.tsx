'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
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

export default function UsersPage() {
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [q, setQ] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const canManage = canManageUsers(getStoredUser());

  async function load() {
    const token = getStoredToken();
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      const qs = params.toString() ? `?${params}` : '';
      const data = await apiFetch<ManagedUser[]>(`/users${qs}`, { token });
      setUsers(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function toggleActive(user: ManagedUser) {
    const token = getStoredToken();
    if (!token || !canManage) return;
    setBusyId(user.id);
    setError(null);
    try {
      if (user.isActive) {
        await apiFetch(`/users/${user.id}/deactivate`, {
          method: 'POST',
          token,
        });
      } else {
        await apiFetch(`/users/${user.id}`, {
          method: 'PATCH',
          token,
          body: JSON.stringify({ isActive: true }),
        });
      }
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <AppShell>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="brand-display text-3xl font-semibold text-[var(--brand-ink)]">
            Utilisateurs
          </h1>
          <p className="mt-1 text-sm text-[var(--brand-muted)]">
            Comptes boutique et assignation des rôles
          </p>
        </div>
        {canManage && (
          <Link
            href="/users/new"
            className="rounded-xl bg-[var(--brand-rose-deep)] px-4 py-2 text-sm font-medium text-white"
          >
            Nouvel utilisateur
          </Link>
        )}
      </div>

      <form
        className="mb-4 flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void load();
        }}
      >
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Nom, username…"
          className="w-full max-w-xs rounded-xl border border-[rgba(44,36,32,0.12)] bg-white/80 px-3 py-2 text-sm"
        />
        <button
          type="submit"
          className="rounded-xl border border-[rgba(184,148,63,0.35)] bg-white px-4 py-2 text-sm"
        >
          Filtrer
        </button>
      </form>

      {error && <p className="mb-3 text-sm text-red-700">{error}</p>}
      {loading ? (
        <p className="text-sm text-[var(--brand-muted)]">Chargement…</p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[rgba(184,148,63,0.2)] bg-white/70">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-[rgba(44,36,32,0.08)] text-[var(--brand-muted)]">
              <tr>
                <th className="px-4 py-3 font-medium">Nom</th>
                <th className="px-4 py-3 font-medium">Identifiant</th>
                <th className="px-4 py-3 font-medium">Rôles</th>
                <th className="px-4 py-3 font-medium">Statut</th>
                {canManage && (
                  <th className="px-4 py-3 font-medium">Actions</th>
                )}
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr
                  key={u.id}
                  className="border-b border-[rgba(44,36,32,0.05)]"
                >
                  <td className="px-4 py-3">
                    <Link
                      href={`/users/${u.id}`}
                      className="font-medium text-[var(--brand-rose-deep)] hover:underline"
                    >
                      {u.name}
                    </Link>
                  </td>
                  <td className="px-4 py-3">{u.username}</td>
                  <td className="px-4 py-3">
                    {u.roles.map((r) => r.code).join(', ')}
                  </td>
                  <td className="px-4 py-3">
                    {u.isActive ? 'Actif' : 'Désactivé'}
                  </td>
                  {canManage && (
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        disabled={busyId === u.id}
                        onClick={() => void toggleActive(u)}
                        className="rounded-lg border border-[rgba(44,36,32,0.12)] bg-white px-3 py-1 text-xs disabled:opacity-50"
                      >
                        {u.isActive ? 'Désactiver' : 'Réactiver'}
                      </button>
                    </td>
                  )}
                </tr>
              ))}
              {users.length === 0 && (
                <tr>
                  <td
                    colSpan={canManage ? 5 : 4}
                    className="px-4 py-6 text-center text-[var(--brand-muted)]"
                  >
                    Aucun utilisateur
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </AppShell>
  );
}
