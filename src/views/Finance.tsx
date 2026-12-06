import { useEffect, useMemo, useState } from 'react'
import { Download, Printer, RefreshCw } from 'lucide-react'
import { api } from '../lib/api'
import { formatMoney, formatDate } from '../lib/format'
import {
  downloadCsv,
  printFinanceReport,
  type FinanceDashboard,
} from '../lib/finance'
import { Toast } from '../components/Toast'
import { useAuth } from '../lib/auth'

function periodPreset(kind: 'day' | 'week' | 'month' | 'quarter' | 'year') {
  const to = new Date()
  const from = new Date()
  if (kind === 'day') {
    /* same day */
  } else if (kind === 'week') {
    from.setDate(to.getDate() - 6)
  } else if (kind === 'month') {
    from.setDate(1)
  } else if (kind === 'quarter') {
    const q = Math.floor(to.getMonth() / 3) * 3
    from.setMonth(q, 1)
  } else {
    from.setMonth(0, 1)
  }
  return { from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10) }
}

export function Finance() {
  const { user } = useAuth()
  const [from, setFrom] = useState(() => periodPreset('month').from)
  const [to, setTo] = useState(() => periodPreset('month').to)
  const [dash, setDash] = useState<FinanceDashboard | null>(null)
  const [loading, setLoading] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [closureKey, setClosureKey] = useState(() => new Date().toISOString().slice(0, 7))
  const [closures, setClosures] = useState<
    { id: string; periodType: string; periodKey: string; closedAt: string; closedByName?: string }[]
  >([])

  function flash(msg: string) {
    setToast(msg)
    window.setTimeout(() => setToast(null), 2800)
  }

  async function load() {
    setLoading(true)
    try {
      const [d, c] = await Promise.all([
        api<{ dashboard: FinanceDashboard }>(
          `/api/finance/dashboard?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
        ),
        api<{ closures: typeof closures }>('/api/finance/closures'),
      ])
      setDash(d.dashboard)
      setClosures(c.closures)
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Erreur chargement finances.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const maxSeries = useMemo(() => {
    if (!dash?.series.length) return 1
    return Math.max(1, ...dash.series.map((s) => Math.max(s.revenue, s.expenses, s.purchases)))
  }, [dash])

  function exportCsv() {
    if (!dash) return
    downloadCsv(`eclat-plus-bilan-${from}_${to}.csv`, [
      ['Indicateur', 'Montant FCFA'],
      ['Chiffre d’affaires', dash.revenue],
      ['COGS', dash.cogs],
      ['Marge brute', dash.grossMargin],
      ['Achats', dash.purchases],
      ['Dépenses', dash.expenses],
      ['Frais livraison facturés', dash.deliveryFeesBilled],
      ['Coût réel livraison', dash.deliveryCosts],
      ['Marge livraison', dash.deliveryMargin],
      ['Payé fournisseurs', dash.supplierPaid],
      ['Dettes fournisseurs', dash.supplierDebt],
      ['Trésorerie', dash.treasuryBalance],
      ['Résultat estimé', dash.estimatedResult],
    ])
  }

  function exportPdf() {
    if (!dash) return
    printFinanceReport(
      `Bilan ${from} → ${to}`,
      `<p class="meta">Utilisateur : ${user?.name || '—'}</p>
      <table>
        <tr><th>Indicateur</th><th>Montant</th></tr>
        <tr><td>Chiffre d’affaires</td><td>${formatMoney(dash.revenue, { suffix: false })}</td></tr>
        <tr><td>Coût des marchandises vendues</td><td>${formatMoney(dash.cogs, { suffix: false })}</td></tr>
        <tr><td>Marge brute</td><td>${formatMoney(dash.grossMargin, { suffix: false })}</td></tr>
        <tr><td>Achats</td><td>${formatMoney(dash.purchases, { suffix: false })}</td></tr>
        <tr><td>Dépenses</td><td>${formatMoney(dash.expenses, { suffix: false })}</td></tr>
        <tr><td>Marge livraison</td><td>${formatMoney(dash.deliveryMargin, { suffix: false })}</td></tr>
        <tr><td>Dettes fournisseurs</td><td>${formatMoney(dash.supplierDebt, { suffix: false })}</td></tr>
        <tr><td>Trésorerie</td><td>${formatMoney(dash.treasuryBalance, { suffix: false })}</td></tr>
        <tr class="tot"><td>Résultat estimé</td><td>${formatMoney(dash.estimatedResult, { suffix: false })}</td></tr>
      </table>`,
    )
  }

  async function closePeriod(periodType: 'month' | 'year') {
    try {
      await api('/api/finance/closures', {
        method: 'POST',
        json: {
          periodType,
          periodKey: periodType === 'month' ? closureKey : closureKey.slice(0, 4),
        },
      })
      flash('Période clôturée.')
      await load()
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Clôture impossible.')
    }
  }

  return (
    <>
      <header className="topbar">
        <div>
          <h1 className="page-title">Finances</h1>
          <p className="page-subtitle">Tableau de bord, bilans et clôtures — montants en FCFA</p>
        </div>
        <div className="row-actions">
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => void load()} disabled={loading}>
            <RefreshCw size={14} /> Actualiser
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={exportCsv} disabled={!dash}>
            <Download size={14} /> Excel/CSV
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={exportPdf} disabled={!dash}>
            <Printer size={14} /> PDF
          </button>
        </div>
      </header>

      <section className="panel" style={{ marginBottom: '1rem' }}>
        <div className="form-grid">
          <div className="field">
            <label>Du</label>
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div className="field">
            <label>Au</label>
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
          <div className="field full">
            <label>Raccourcis</label>
            <div className="chips">
              {(
                [
                  ['day', 'Jour'],
                  ['week', 'Semaine'],
                  ['month', 'Mois'],
                  ['quarter', 'Trimestre'],
                  ['year', 'Année'],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  className="chip"
                  onClick={() => {
                    const p = periodPreset(k)
                    setFrom(p.from)
                    setTo(p.to)
                  }}
                >
                  {label}
                </button>
              ))}
              <button type="button" className="btn btn-primary btn-sm" onClick={() => void load()}>
                Appliquer
              </button>
            </div>
          </div>
        </div>
      </section>

      {dash && (
        <>
          <section className="stats-row">
            {[
              ['CA période', dash.revenue],
              ['Achats', dash.purchases],
              ['Dépenses', dash.expenses],
              ['Marge brute', dash.grossMargin],
              ['Marge livraison', dash.deliveryMargin],
              ['Dettes fournisseurs', dash.supplierDebt],
              ['Trésorerie', dash.treasuryBalance],
              ['Résultat estimé', dash.estimatedResult],
            ].map(([label, value]) => (
              <article key={String(label)} className="stat">
                <div className="stat-label">{label}</div>
                <div className="stat-value">{formatMoney(Number(value))}</div>
              </article>
            ))}
          </section>

          <section className="panel" style={{ marginBottom: '1rem' }}>
            <div className="panel-header">
              <h2 className="panel-title">Évolution ({dash.series.length} j)</h2>
            </div>
            <div className="finance-bars">
              {dash.series.map((s) => (
                <div key={s.key} className="finance-bar-col" title={s.key}>
                  <div className="finance-bar-stack">
                    <div
                      className="finance-bar revenue"
                      style={{ height: `${(s.revenue / maxSeries) * 100}%` }}
                    />
                    <div
                      className="finance-bar expense"
                      style={{ height: `${(s.expenses / maxSeries) * 100}%` }}
                    />
                  </div>
                  <div className="finance-bar-label">{s.key.slice(5)}</div>
                </div>
              ))}
            </div>
            <p className="muted" style={{ fontSize: '0.8rem' }}>
              Vert = CA · Rouge = dépenses · COGS = {formatMoney(dash.cogs)} · Ventes = {dash.salesCount} ·
              Unités = {dash.unitsSold}
            </p>
          </section>

          <section className="panel" style={{ marginBottom: '1rem' }}>
            <div className="panel-header">
              <h2 className="panel-title">Répartition dépenses</h2>
            </div>
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Catégorie</th>
                    <th>Total</th>
                  </tr>
                </thead>
                <tbody>
                  {dash.expensesByCategory.length === 0 ? (
                    <tr>
                      <td colSpan={2} className="empty">
                        Aucune dépense sur la période.
                      </td>
                    </tr>
                  ) : (
                    dash.expensesByCategory.map((c) => (
                      <tr key={c.name}>
                        <td>{c.name}</td>
                        <td className="strong">{formatMoney(c.total, { suffix: false })}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      <section className="panel">
        <div className="panel-header">
          <h2 className="panel-title">Clôtures</h2>
        </div>
        <div className="form-grid">
          <div className="field">
            <label>Période (YYYY-MM)</label>
            <input value={closureKey} onChange={(e) => setClosureKey(e.target.value)} placeholder="2026-03" />
          </div>
          <div className="field" style={{ display: 'flex', gap: '0.5rem', alignItems: 'end' }}>
            <button type="button" className="btn btn-secondary" onClick={() => void closePeriod('month')}>
              Clôturer le mois
            </button>
            <button type="button" className="btn btn-danger" onClick={() => void closePeriod('year')}>
              Clôturer l’année
            </button>
          </div>
        </div>
        <div className="table-wrap" style={{ marginTop: '1rem' }}>
          <table className="data">
            <thead>
              <tr>
                <th>Type</th>
                <th>Période</th>
                <th>Date</th>
                <th>Par</th>
              </tr>
            </thead>
            <tbody>
              {closures.length === 0 ? (
                <tr>
                  <td colSpan={4} className="empty">
                    Aucune clôture.
                  </td>
                </tr>
              ) : (
                closures.map((c) => (
                  <tr key={c.id}>
                    <td>{c.periodType}</td>
                    <td>{c.periodKey}</td>
                    <td>{formatDate(c.closedAt)}</td>
                    <td>{c.closedByName || '—'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
      <Toast message={toast} />
    </>
  )
}
