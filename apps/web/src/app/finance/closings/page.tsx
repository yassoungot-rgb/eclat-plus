'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { formatFcfa } from '@eclat-plus/shared';
import { AppShell } from '@/components/AppShell';
import {
  apiFetch,
  getStoredToken,
  type DailyClosing,
} from '@/lib/api';

export default function ClosingsPage() {
  const [items, setItems] = useState<DailyClosing[]>([]);
  const [selected, setSelected] = useState<DailyClosing | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) return;
    apiFetch<DailyClosing[]>('/finance/closings', { token })
      .then(setItems)
      .catch((e) => setError(e instanceof Error ? e.message : 'Erreur'));
  }, []);

  async function openDetail(idOrDate: string) {
    const token = getStoredToken();
    if (!token) return;
    try {
      const c = await apiFetch<DailyClosing>(
        `/finance/closings/${idOrDate}`,
        { token },
      );
      setSelected(c);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur');
    }
  }

  return (
    <AppShell>
      <header className="mb-6">
        <h1 className="brand-display text-3xl font-bold">Clôtures journalières</h1>
        <p className="mt-1 text-sm text-[var(--brand-muted)]">
          Historique des bilans A–E — jours précédents consultables
        </p>
        <Link href="/finance" className="mt-2 inline-block text-sm underline">
          ← Retour caisse
        </Link>
      </header>

      {error && (
        <p className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_1.1fr]">
        <ul className="space-y-2">
          {items.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => void openDetail(c.id)}
                className="w-full rounded-xl border border-[rgba(44,36,32,0.08)] bg-white/70 px-4 py-3 text-left text-sm transition hover:bg-white"
              >
                <span className="font-medium">
                  {String(c.businessDate).slice(0, 10)} · {c.status}
                </span>
                <span className="mt-1 block text-[var(--brand-muted)]">
                  E {formatFcfa(c.expectedBalance)} · écart{' '}
                  {formatFcfa(c.variance ?? 0)}
                </span>
              </button>
            </li>
          ))}
          {items.length === 0 && (
            <li className="text-sm text-[var(--brand-muted)]">
              Aucune clôture pour l’instant.
            </li>
          )}
        </ul>

        {selected && (
          <article className="rounded-2xl border border-[rgba(184,148,63,0.25)] bg-white/80 p-5 text-sm">
            <h2 className="text-lg font-semibold">
              Bilan {String(selected.businessDate).slice(0, 10)}
            </h2>
            <dl className="mt-4 grid grid-cols-2 gap-3">
              <div>
                <dt className="text-[var(--brand-muted)]">A Ouverture</dt>
                <dd className="font-medium">
                  {formatFcfa(selected.openingBalance)}
                </dd>
              </div>
              <div>
                <dt className="text-[var(--brand-muted)]">B Directs</dt>
                <dd className="font-medium">
                  {formatFcfa(selected.directReceipts)}
                </dd>
              </div>
              <div>
                <dt className="text-[var(--brand-muted)]">C Reversements</dt>
                <dd className="font-medium">
                  {formatFcfa(selected.remittances)}
                </dd>
              </div>
              <div>
                <dt className="text-[var(--brand-muted)]">D Dépenses</dt>
                <dd className="font-medium">
                  {formatFcfa(selected.expensesTotal)}
                </dd>
              </div>
              <div>
                <dt className="text-[var(--brand-muted)]">E Théorique</dt>
                <dd className="font-medium">
                  {formatFcfa(selected.expectedBalance)}
                </dd>
              </div>
              <div>
                <dt className="text-[var(--brand-muted)]">Compté / écart</dt>
                <dd className="font-medium">
                  {formatFcfa(selected.countedBalance ?? 0)} /{' '}
                  {formatFcfa(selected.variance ?? 0)}
                </dd>
              </div>
            </dl>
            {selected.notes && (
              <p className="mt-4 text-[var(--brand-muted)]">
                Commentaire : {selected.notes}
              </p>
            )}
            {selected.closedBy && (
              <p className="mt-2 text-xs text-[var(--brand-muted)]">
                Clôturé par {selected.closedBy.name}
                {selected.closedAt
                  ? ` · ${new Date(selected.closedAt).toLocaleString('fr-FR')}`
                  : ''}
              </p>
            )}
          </article>
        )}
      </div>
    </AppShell>
  );
}
