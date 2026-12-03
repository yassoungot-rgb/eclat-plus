'use client';

import { useEffect, useState } from 'react';
import { BRAND_NAME, formatFcfa } from '@eclat-plus/shared';
import { AppShell } from '@/components/AppShell';
import {
  apiFetch,
  canReadReports,
  downloadReportExport,
  getStoredToken,
  getStoredUser,
  type ReportMeta,
  type ReportPayload,
} from '@/lib/api';

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function monthStartIso() {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1))
    .toISOString()
    .slice(0, 10);
}

export default function ReportsPage() {
  const user = getStoredUser();
  const allowed = canReadReports(user);

  const [meta, setMeta] = useState<ReportMeta | null>(null);
  const [type, setType] = useState('bilan');
  const [period, setPeriod] = useState('month');
  const [dateFrom, setDateFrom] = useState(monthStartIso());
  const [dateTo, setDateTo] = useState(todayIso());
  const [report, setReport] = useState<ReportPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState<'pdf' | 'xlsx' | null>(null);

  useEffect(() => {
    const token = getStoredToken();
    if (!token || !allowed) return;
    apiFetch<ReportMeta>('/reports/meta', { token })
      .then((m) => {
        setMeta(m);
        if (m.kinds[0]) setType(m.kinds[0].id);
      })
      .catch((e) =>
        setError(e instanceof Error ? e.message : 'Erreur meta rapports'),
      );
  }, [allowed]);

  async function load() {
    const token = getStoredToken();
    if (!token || !allowed) return;
    setLoading(true);
    setError(null);
    try {
      const q = new URLSearchParams({
        type,
        period,
        dateFrom,
        dateTo,
      });
      const res = await apiFetch<ReportPayload>(`/reports?${q}`, { token });
      setReport(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur');
      setReport(null);
    } finally {
      setLoading(false);
    }
  }

  async function onExport(format: 'pdf' | 'xlsx') {
    const token = getStoredToken();
    if (!token) return;
    setExporting(format);
    setError(null);
    try {
      await downloadReportExport({
        token,
        type,
        period,
        dateFrom,
        dateTo,
        format,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Export échoué');
    } finally {
      setExporting(null);
    }
  }

  if (!allowed) {
    return (
      <AppShell>
        <p className="text-[var(--brand-muted)]">
          Rapports réservés aux rôles Admin, Gérant, Comptable et Super Admin.
        </p>
      </AppShell>
    );
  }

  const data = report?.data as Record<string, unknown> | undefined;
  const totaux = (data?.totaux as Record<string, number> | undefined) || {};
  const rows = (data?.rows as Array<Record<string, unknown>> | undefined) || [];
  const selectedMeta = meta?.kinds.find((k) => k.id === type);

  return (
    <AppShell>
      <header className="mb-6">
        <h1 className="brand-display text-3xl font-bold">{BRAND_NAME}</h1>
        <p className="mt-1 text-sm text-[var(--brand-muted)]">
          Rapports & exports — données réelles (PDF / Excel téléchargeables)
        </p>
      </header>

      <section className="mb-6 rounded-2xl border border-[rgba(184,148,63,0.25)] bg-white/75 p-5 backdrop-blur-md">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block text-sm">
            <span className="mb-1 block text-[var(--brand-muted)]">Rapport</span>
            <select
              className="w-full rounded-xl border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2"
              value={type}
              onChange={(e) => setType(e.target.value)}
            >
              {(meta?.kinds || [{ id: 'bilan', label: 'Bilan période' }]).map(
                (k) => (
                  <option key={k.id} value={k.id}>
                    {k.label}
                  </option>
                ),
              )}
            </select>
          </label>

          <label className="block text-sm">
            <span className="mb-1 block text-[var(--brand-muted)]">Période</span>
            <select
              className="w-full rounded-xl border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2"
              value={period}
              onChange={(e) => setPeriod(e.target.value)}
            >
              {(
                meta?.periods || [
                  { id: 'day', label: 'Jour' },
                  { id: 'week', label: 'Semaine' },
                  { id: 'month', label: 'Mois' },
                  { id: 'year', label: 'Année' },
                  { id: 'custom', label: 'Personnalisé' },
                ]
              ).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>

          <label className="block text-sm">
            <span className="mb-1 block text-[var(--brand-muted)]">Du</span>
            <input
              type="date"
              className="w-full rounded-xl border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
            />
          </label>

          <label className="block text-sm">
            <span className="mb-1 block text-[var(--brand-muted)]">Au</span>
            <input
              type="date"
              className="w-full rounded-xl border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
            />
          </label>
        </div>

        {selectedMeta && (
          <p className="mt-3 text-sm text-[var(--brand-muted)]">
            {selectedMeta.description}
          </p>
        )}

        <div className="mt-4 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="rounded-xl bg-[var(--brand-rose-deep)] px-4 py-2 text-sm font-medium text-white transition hover:opacity-90 disabled:opacity-60"
          >
            {loading ? 'Chargement…' : 'Afficher'}
          </button>
          <button
            type="button"
            onClick={() => void onExport('pdf')}
            disabled={!!exporting}
            className="rounded-xl border border-[rgba(44,36,32,0.15)] bg-white/90 px-4 py-2 text-sm font-medium transition hover:bg-white disabled:opacity-60"
          >
            {exporting === 'pdf' ? 'PDF…' : 'Exporter PDF'}
          </button>
          <button
            type="button"
            onClick={() => void onExport('xlsx')}
            disabled={!!exporting}
            className="rounded-xl border border-[rgba(184,148,63,0.45)] bg-[rgba(184,148,63,0.12)] px-4 py-2 text-sm font-medium transition hover:bg-[rgba(184,148,63,0.2)] disabled:opacity-60"
          >
            {exporting === 'xlsx' ? 'Excel…' : 'Exporter Excel'}
          </button>
        </div>
      </section>

      {error && (
        <p className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </p>
      )}

      {report && (
        <section className="animate-[rise_0.4s_ease] space-y-6">
          <div className="rounded-2xl border border-[rgba(44,36,32,0.08)] bg-white/70 p-5">
            <h2 className="text-lg font-semibold">{report.label}</h2>
            <p className="mt-1 text-sm text-[var(--brand-muted)]">
              {report.period.from} → {report.period.to} · {report.period.preset}
            </p>

            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {Object.entries(totaux).map(([key, value]) => (
                <div
                  key={key}
                  className="rounded-xl border border-[rgba(44,36,32,0.06)] bg-[rgba(255,250,246,0.9)] px-4 py-3"
                >
                  <p className="text-xs uppercase tracking-wide text-[var(--brand-muted)]">
                    {key}
                  </p>
                  <p className="mt-1 text-lg font-semibold">
                    {typeof value === 'number' &&
                    !key.toLowerCase().includes('count') &&
                    !key.toLowerCase().includes('products') &&
                    !key.toLowerCase().includes('couriers') &&
                    key !== 'delivered' &&
                    key !== 'failed' &&
                    key !== 'lowStock' &&
                    key !== 'outOfStock' &&
                    key !== 'quantitySold'
                      ? formatFcfa(value)
                      : String(value)}
                  </p>
                </div>
              ))}
            </div>

            {typeof data?.note === 'string' && (
              <p className="mt-4 text-sm text-[var(--brand-muted)]">
                {data.note}
              </p>
            )}
          </div>

          {rows.length > 0 && (
            <div className="overflow-x-auto rounded-2xl border border-[rgba(44,36,32,0.08)] bg-white/70">
              <table className="min-w-full text-left text-sm">
                <thead className="border-b border-[rgba(44,36,32,0.08)] text-xs uppercase text-[var(--brand-muted)]">
                  <tr>
                    {Object.keys(rows[0])
                      .slice(0, 8)
                      .map((k) => (
                        <th key={k} className="px-4 py-3 font-medium">
                          {k}
                        </th>
                      ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(0, 100).map((row, idx) => (
                    <tr
                      key={idx}
                      className="border-b border-[rgba(44,36,32,0.05)]"
                    >
                      {Object.keys(rows[0])
                        .slice(0, 8)
                        .map((k) => {
                          const v = row[k];
                          const display =
                            typeof v === 'number' &&
                            (k.includes('total') ||
                              k.includes('amount') ||
                              k.includes('revenue') ||
                              k.includes('sales') ||
                              k.includes('collected') ||
                              k.includes('remitted') ||
                              k.includes('Fee') ||
                              k.includes('Price') ||
                              k === 'A' ||
                              k === 'B' ||
                              k === 'C' ||
                              k === 'D' ||
                              k === 'E' ||
                              k === 'ca')
                              ? formatFcfa(v)
                              : v == null
                                ? '—'
                                : typeof v === 'object'
                                  ? JSON.stringify(v)
                                  : String(v);
                          return (
                            <td key={k} className="px-4 py-2.5 whitespace-nowrap">
                              {display}
                            </td>
                          );
                        })}
                    </tr>
                  ))}
                </tbody>
              </table>
              {rows.length > 100 && (
                <p className="px-4 py-3 text-xs text-[var(--brand-muted)]">
                  Aperçu limité à 100 lignes — l’export Excel contient le détail
                  complet.
                </p>
              )}
            </div>
          )}
        </section>
      )}
    </AppShell>
  );
}
