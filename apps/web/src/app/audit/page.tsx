'use client';

import { useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import {
  apiFetch,
  canReadAudit,
  getStoredToken,
  getStoredUser,
} from '@/lib/api';

type AuditItem = {
  id: string;
  action: string;
  entity: string;
  entityId: string | null;
  createdAt: string;
  ip: string | null;
  user: { id: string; name: string; username: string } | null;
  beforeJson?: unknown;
  afterJson?: unknown;
};

type AuditList = {
  items: AuditItem[];
  total: number;
  limit: number;
  offset: number;
};

export default function AuditPage() {
  const allowed = canReadAudit(getStoredUser());
  const [data, setData] = useState<AuditList | null>(null);
  const [q, setQ] = useState('');
  const [action, setAction] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<AuditItem | null>(null);

  async function load(offset = 0) {
    const token = getStoredToken();
    if (!token || !allowed) return;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      if (action.trim()) params.set('action', action.trim());
      params.set('limit', '40');
      params.set('offset', String(offset));
      const res = await apiFetch<AuditList>(`/audit?${params}`, { token });
      setData(res);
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

  if (!allowed) {
    return (
      <AppShell>
        <p className="text-sm text-red-700">
          Accès réservé Admin / Super Admin.
        </p>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="mb-6">
        <h1 className="brand-display text-3xl font-semibold">Journal d’audit</h1>
        <p className="mt-1 text-sm text-[var(--brand-muted)]">
          Opérations sensibles : login, stocks, clôtures, reversements,
          annulations, users…
        </p>
      </div>

      <form
        className="mb-4 flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void load(0);
        }}
      >
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Recherche libre…"
          className="w-full max-w-xs rounded-xl border border-[rgba(44,36,32,0.12)] bg-white/80 px-3 py-2 text-sm"
        />
        <input
          value={action}
          onChange={(e) => setAction(e.target.value)}
          placeholder="Action (LOGIN_FAIL…)"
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
        <>
          <p className="mb-2 text-xs text-[var(--brand-muted)]">
            {data?.total ?? 0} entrée(s)
          </p>
          <div className="overflow-x-auto rounded-2xl border border-[rgba(184,148,63,0.2)] bg-white/70">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-[rgba(44,36,32,0.08)] text-[var(--brand-muted)]">
                <tr>
                  <th className="px-4 py-3 font-medium">Date</th>
                  <th className="px-4 py-3 font-medium">Action</th>
                  <th className="px-4 py-3 font-medium">Entité</th>
                  <th className="px-4 py-3 font-medium">Utilisateur</th>
                  <th className="px-4 py-3 font-medium">Détail</th>
                </tr>
              </thead>
              <tbody>
                {(data?.items ?? []).map((row) => (
                  <tr
                    key={row.id}
                    className="border-b border-[rgba(44,36,32,0.05)]"
                  >
                    <td className="px-4 py-3 whitespace-nowrap">
                      {new Date(row.createdAt).toLocaleString('fr-FR')}
                    </td>
                    <td className="px-4 py-3 font-medium">{row.action}</td>
                    <td className="px-4 py-3">
                      {row.entity}
                      {row.entityId ? (
                        <span className="block text-xs text-[var(--brand-muted)]">
                          {row.entityId.slice(0, 12)}…
                        </span>
                      ) : null}
                    </td>
                    <td className="px-4 py-3">
                      {row.user
                        ? `${row.user.name} (@${row.user.username})`
                        : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        className="text-[var(--brand-rose-deep)] underline"
                        onClick={() => setSelected(row)}
                      >
                        Voir
                      </button>
                    </td>
                  </tr>
                ))}
                {(data?.items.length ?? 0) === 0 && (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-4 py-6 text-center text-[var(--brand-muted)]"
                    >
                      Aucune entrée
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {data && data.total > data.limit && (
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                disabled={data.offset <= 0}
                className="rounded-lg border bg-white px-3 py-1 text-sm disabled:opacity-40"
                onClick={() => void load(Math.max(0, data.offset - data.limit))}
              >
                Précédent
              </button>
              <button
                type="button"
                disabled={data.offset + data.limit >= data.total}
                className="rounded-lg border bg-white px-3 py-1 text-sm disabled:opacity-40"
                onClick={() => void load(data.offset + data.limit)}
              >
                Suivant
              </button>
            </div>
          )}
        </>
      )}

      {selected && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/30 p-4 sm:items-center">
          <div className="max-h-[80vh] w-full max-w-2xl overflow-auto rounded-2xl bg-[var(--brand-cream)] p-5 shadow-lg">
            <div className="mb-3 flex items-start justify-between gap-3">
              <div>
                <h2 className="font-semibold">{selected.action}</h2>
                <p className="text-sm text-[var(--brand-muted)]">
                  {selected.entity} ·{' '}
                  {new Date(selected.createdAt).toLocaleString('fr-FR')}
                </p>
              </div>
              <button
                type="button"
                className="text-sm underline"
                onClick={() => setSelected(null)}
              >
                Fermer
              </button>
            </div>
            <pre className="overflow-x-auto rounded-xl bg-white/80 p-3 text-xs">
              {JSON.stringify(
                {
                  before: selected.beforeJson,
                  after: selected.afterJson,
                  ip: selected.ip,
                },
                null,
                2,
              )}
            </pre>
          </div>
        </div>
      )}
    </AppShell>
  );
}
