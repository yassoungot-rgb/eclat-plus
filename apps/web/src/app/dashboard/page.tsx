'use client';

import { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BRAND_NAME, formatFcfa, PAYMENT_METHOD_LABELS } from '@eclat-plus/shared';
import { AppShell } from '@/components/AppShell';
import {
  apiFetch,
  canReadDashboard,
  getStoredToken,
  getStoredUser,
  type DashboardData,
} from '@/lib/api';

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function daysAgoIso(n: number) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}

export default function DashboardPage() {
  const user = getStoredUser();
  const allowed = canReadDashboard(user);
  const [dateFrom, setDateFrom] = useState(daysAgoIso(13));
  const [dateTo, setDateTo] = useState(todayIso());
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function load(from = dateFrom, to = dateTo) {
    const token = getStoredToken();
    if (!token || !allowed) return;
    setLoading(true);
    setError(null);
    try {
      const q = new URLSearchParams({ dateFrom: from, dateTo: to });
      const res = await apiFetch<DashboardData>(`/dashboard?${q}`, { token });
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
        <p className="text-[var(--brand-muted)]">
          Tableau de bord réservé aux rôles gérant / comptable / admin / agent.
        </p>
      </AppShell>
    );
  }

  const methodBars = data
    ? Object.entries(data.encaissements.byMethod).map(([method, total]) => ({
        method:
          PAYMENT_METHOD_LABELS[
            method as keyof typeof PAYMENT_METHOD_LABELS
          ] || method,
        total,
      }))
    : [];

  const sourceBars = data
    ? Object.entries(data.ca.bySource).map(([source, total]) => ({
        source,
        total,
      }))
    : [];

  return (
    <AppShell>
      <header className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="brand-display text-3xl font-bold">{BRAND_NAME}</h1>
          <p className="mt-1 text-sm text-[var(--brand-muted)]">
            Tableau de bord — données réelles (CA ≠ encaissements ≠ reversements)
          </p>
        </div>
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void load();
          }}
        >
          <label className="text-xs text-[var(--brand-muted)]">
            Du
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="mt-1 block rounded-lg border border-[rgba(44,36,32,0.15)] bg-white/80 px-3 py-2 text-sm"
            />
          </label>
          <label className="text-xs text-[var(--brand-muted)]">
            Au
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="mt-1 block rounded-lg border border-[rgba(44,36,32,0.15)] bg-white/80 px-3 py-2 text-sm"
            />
          </label>
          <button
            type="submit"
            className="rounded-xl bg-[var(--brand-rose-deep)] px-4 py-2 text-sm font-medium text-white"
          >
            Filtrer
          </button>
        </form>
      </header>

      {error && (
        <p className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </p>
      )}
      {loading && !data && (
        <p className="text-[var(--brand-muted)]">Chargement…</p>
      )}

      {data && (
        <div className="space-y-6">
          <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Metric
              label="CA (payé / livré)"
              value={formatFcfa(data.ca.total)}
              hint={`${data.ca.orderCount} commande(s)`}
            />
            <Metric
              label="Encaissements"
              value={formatFcfa(data.encaissements.total)}
              hint="Impayés exclus"
            />
            <Metric
              label="Reversements livreurs"
              value={formatFcfa(data.remittances.total)}
              hint="≠ nouvelle vente"
            />
            <Metric
              label="Caisse E (jour)"
              value={formatFcfa(data.caisse.E)}
              hint={data.caisse.locked ? 'Journée clôturée' : 'Ouverte'}
            />
          </section>

          <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-sm">
            <Mini label="Dépenses" value={formatFcfa(data.depenses.total)} />
            <Mini
              label="Résultat (enc. − dép.)"
              value={formatFcfa(data.resultat.encaissementsMoinsDepenses)}
            />
            <Mini
              label="Livraisons actives"
              value={String(data.livraisons.active)}
            />
            <Mini
              label="Stock / créances"
              value={`${data.stocks.outOfStock} rupture · ${data.commandes.unpaidOpen} impayé(s)`}
            />
          </section>

          <section className="rounded-2xl border border-[rgba(184,148,63,0.2)] bg-white/70 p-4 backdrop-blur-md">
            <h2 className="mb-3 text-lg font-semibold">Évolution période</h2>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data.series}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e8d9cc" />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip
                    formatter={(v: number) => formatFcfa(v)}
                    contentStyle={{ borderRadius: 12 }}
                  />
                  <Legend />
                  <Line
                    type="monotone"
                    dataKey="ca"
                    name="CA"
                    stroke="#c97b84"
                    strokeWidth={2}
                    dot={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="encaissements"
                    name="Encaissements"
                    stroke="#b8943f"
                    strokeWidth={2}
                    dot={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="remittances"
                    name="Reversements"
                    stroke="#6b5b54"
                    strokeWidth={2}
                    dot={false}
                    strokeDasharray="4 4"
                  />
                  <Line
                    type="monotone"
                    dataKey="depenses"
                    name="Dépenses"
                    stroke="#8b4513"
                    strokeWidth={2}
                    dot={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </section>

          <section className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-2xl border border-[rgba(184,148,63,0.2)] bg-white/70 p-4">
              <h2 className="mb-3 text-lg font-semibold">CA par source</h2>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={sourceBars}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e8d9cc" />
                    <XAxis dataKey="source" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(v: number) => formatFcfa(v)} />
                    <Bar dataKey="total" fill="#c97b84" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
            <div className="rounded-2xl border border-[rgba(184,148,63,0.2)] bg-white/70 p-4">
              <h2 className="mb-3 text-lg font-semibold">
                Encaissements par moyen
              </h2>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={methodBars}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e8d9cc" />
                    <XAxis dataKey="method" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(v: number) => formatFcfa(v)} />
                    <Bar dataKey="total" fill="#b8943f" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </section>

          <p className="text-xs text-[var(--brand-muted)]">
            {data.distinctions.ventes} · {data.distinctions.encaissements} ·{' '}
            {data.distinctions.remittances}
          </p>
        </div>
      )}
    </AppShell>
  );
}

function Metric({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint: string;
}) {
  return (
    <div className="rounded-2xl border border-[rgba(184,148,63,0.22)] bg-white/75 p-4 backdrop-blur-md">
      <p className="text-xs uppercase tracking-wide text-[var(--brand-muted)]">
        {label}
      </p>
      <p className="mt-2 text-xl font-semibold">{value}</p>
      <p className="mt-1 text-xs text-[var(--brand-muted)]">{hint}</p>
    </div>
  );
}

function Mini({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-white/60 px-4 py-3">
      <p className="text-xs text-[var(--brand-muted)]">{label}</p>
      <p className="mt-1 font-medium">{value}</p>
    </div>
  );
}
