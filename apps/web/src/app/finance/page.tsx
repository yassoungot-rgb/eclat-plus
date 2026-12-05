'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { formatFcfa } from '@eclat-plus/shared';
import { AppShell } from '@/components/AppShell';
import {
  apiFetch,
  canCloseDay,
  canWriteFinance,
  getStoredToken,
  getStoredUser,
  type CashStatus,
  type DailyClosing,
} from '@/lib/api';

export default function FinanceCashPage() {
  const user = getStoredUser();
  const canWrite = canWriteFinance(user);
  const canClose = canCloseDay(user);
  const [status, setStatus] = useState<CashStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openAmount, setOpenAmount] = useState('0');
  const [counted, setCounted] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() {
    const token = getStoredToken();
    if (!token) return;
    try {
      const s = await apiFetch<CashStatus>('/finance/cash', { token });
      setStatus(s);
      setCounted(String(s.E_expectedBalance));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur');
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function openCash() {
    const token = getStoredToken();
    if (!token) return;
    setBusy(true);
    try {
      await apiFetch('/finance/cash/open', {
        method: 'POST',
        token,
        body: JSON.stringify({ amount: Number(openAmount) || 0 }),
      });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur');
    } finally {
      setBusy(false);
    }
  }

  async function closeDay() {
    const token = getStoredToken();
    if (!token) return;
    setBusy(true);
    try {
      await apiFetch<DailyClosing>('/finance/closings', {
        method: 'POST',
        token,
        body: JSON.stringify({
          countedBalance: Number(counted) || 0,
          notes: notes || undefined,
        }),
      });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell>
      <header className="mb-6">
        <h1 className="brand-display text-3xl font-bold">Caisse du jour</h1>
        <p className="mt-1 text-sm text-[var(--brand-muted)]">
          Bilan A–E · une seule caisse V1 · FCFA entiers
        </p>
        <div className="mt-3 flex flex-wrap gap-2 text-sm">
          <Link href="/finance/payments" className="underline">
            Encaissements
          </Link>
          <Link href="/finance/expenses" className="underline">
            Dépenses
          </Link>
          <Link href="/finance/closings" className="underline">
            Historique clôtures
          </Link>
        </div>
      </header>

      {error && (
        <p className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </p>
      )}

      {status && (
        <div className="space-y-6">
          <p className="text-sm text-[var(--brand-muted)]">
            {status.register.name} · {status.businessDate} ·{' '}
            {status.locked ? (
              <span className="font-semibold text-[var(--brand-rose-deep)]">
                Clôturée (verrouillée)
              </span>
            ) : (
              'Ouverte'
            )}
          </p>

          <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <Tile letter="A" label="Ouverture" value={status.A_openingBalance} />
            <Tile letter="B" label="Encaissements directs" value={status.B_directReceipts} />
            <Tile letter="C" label="Reversements" value={status.C_remittances} />
            <Tile letter="D" label="Dépenses" value={status.D_expenses} />
            <Tile letter="E" label="Solde théorique" value={status.E_expectedBalance} highlight />
          </section>

          <section className="rounded-2xl border border-[rgba(184,148,63,0.2)] bg-white/70 p-5 text-sm">
            <p>
              Ventes (CA jour) : <strong>{formatFcfa(status.sales.total)}</strong>{' '}
              · marge approx. {formatFcfa(status.sales.margin)} ·{' '}
              {status.sales.orderCount} cmd
            </p>
            <p className="mt-2 text-[var(--brand-muted)]">
              {status.encaissements.note} · Créances ouvertes :{' '}
              {status.unpaidOpenCount}
            </p>
          </section>

          {canWrite && !status.locked && status.A_openingBalance === 0 && (
            <section className="flex flex-wrap items-end gap-3 rounded-2xl bg-white/70 p-4">
              <label className="text-sm">
                Ouverture caisse (A)
                <input
                  type="number"
                  min={0}
                  value={openAmount}
                  onChange={(e) => setOpenAmount(e.target.value)}
                  className="mt-1 block w-40 rounded-lg border border-[rgba(44,36,32,0.15)] bg-white px-3 py-2"
                />
              </label>
              <button
                type="button"
                disabled={busy}
                onClick={() => void openCash()}
                className="rounded-xl bg-[var(--brand-rose-deep)] px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
              >
                Ouvrir
              </button>
            </section>
          )}

          {canClose && !status.locked && (
            <section className="space-y-3 rounded-2xl border border-[rgba(201,123,132,0.35)] bg-white/80 p-5">
              <h2 className="text-lg font-semibold">Clôturer la journée</h2>
              <p className="text-sm text-[var(--brand-muted)]">
                Verrouille paiements, dépenses et reversements du jour.
              </p>
              <label className="block text-sm">
                Solde compté
                <input
                  type="number"
                  min={0}
                  value={counted}
                  onChange={(e) => setCounted(e.target.value)}
                  className="mt-1 block w-48 rounded-lg border border-[rgba(44,36,32,0.15)] bg-white px-3 py-2"
                />
              </label>
              <p className="text-sm">
                Écart prévisionnel :{' '}
                {formatFcfa((Number(counted) || 0) - status.E_expectedBalance)}
              </p>
              <label className="block text-sm">
                Commentaire (obligatoire si écart ≠ 0)
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  rows={2}
                  className="mt-1 w-full rounded-lg border border-[rgba(44,36,32,0.15)] bg-white px-3 py-2"
                />
              </label>
              <button
                type="button"
                disabled={busy}
                onClick={() => void closeDay()}
                className="rounded-xl bg-[var(--brand-ink)] px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
              >
                Clôturer et verrouiller
              </button>
            </section>
          )}
        </div>
      )}
    </AppShell>
  );
}

function Tile({
  letter,
  label,
  value,
  highlight,
}: {
  letter: string;
  label: string;
  value: number;
  highlight?: boolean;
}) {
  return (
    <div
      className={`rounded-2xl p-4 ${
        highlight
          ? 'border border-[rgba(201,123,132,0.4)] bg-[rgba(201,123,132,0.12)]'
          : 'border border-[rgba(184,148,63,0.2)] bg-white/70'
      }`}
    >
      <p className="text-xs text-[var(--brand-muted)]">
        {letter} · {label}
      </p>
      <p className="mt-2 text-lg font-semibold">{formatFcfa(value)}</p>
    </div>
  );
}
