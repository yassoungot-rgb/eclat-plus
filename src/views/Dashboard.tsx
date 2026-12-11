import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, Package, ShoppingBag, Truck } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { useBoutique } from '../lib/store'
import { ROLE_ACCESS_MODES } from '../lib/roles'
import { formatMoney, formatTime, isInDateRange, todayLabel } from '../lib/format'
import {
  computeLivreurSituationDuJour,
  shiftDayKey,
  todayKey,
} from '../../lib/livreur-situation'
import {
  DELIVERY_STATUS_LABELS,
  SALE_STATUS_LABELS,
  isCountedSale,
  isPendingSale,
  saleAmountFor,
  saleStatusBadgeClass,
} from '../types'

/** Same presets as Finances — default dashboard period stays « today ». */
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

function normalizeRange(from: string, to: string) {
  return from <= to ? { from, to } : { from: to, to: from }
}

export function Dashboard() {
  const { user, canAccess } = useAuth()
  const { data, lowStockProducts } = useBoutique()
  const role = user?.role || 'vendeur'
  const mode = ROLE_ACCESS_MODES[role]
  const isLivreur = role === 'livreur'
  const isMagasinier = role === 'magasinier'
  const showSales = canAccess('/ventes') || canAccess('/rapports')
  const showStock = canAccess('/stock')
  const showDeliveries = canAccess('/livraisons')

  const today = todayKey()
  const [from, setFrom] = useState(today)
  const [to, setTo] = useState(today)
  const range = useMemo(() => normalizeRange(from, to), [from, to])
  const isSingleDay = range.from === range.to
  const isTodayRange = isSingleDay && range.from === today

  const [situationDay, setSituationDay] = useState(todayKey)
  const isTodaySituation = situationDay === todayKey()
  const deliveries = isLivreur
    ? data.deliveries.filter((d) => d.carrierId === user?.livreurId)
    : data.deliveries
  const salesById = useMemo(() => new Map(data.sales.map((s) => [s.id, s])), [data.sales])
  const livreurSituation = useMemo(() => {
    if (!isLivreur) return null
    return computeLivreurSituationDuJour(
      deliveries.map((d) => ({
        status: d.status,
        total: d.total,
        deliveryFee: d.deliveryFee,
        createdAt: d.createdAt,
        updatedAt: d.updatedAt,
        deliveredAt: d.deliveredAt,
        saleAmount: saleAmountFor(d.saleId ? salesById.get(d.saleId) : undefined),
      })),
      situationDay,
    )
  }, [isLivreur, deliveries, salesById, situationDay])

  const inRange = (iso: string) => isInDateRange(iso, range.from, range.to)

  const rangeSales = useMemo(
    () => data.sales.filter((s) => inRange(s.createdAt) && isCountedSale(s)),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- inRange closed over range
    [data.sales, range.from, range.to],
  )
  const rangePending = useMemo(
    () => data.sales.filter((s) => inRange(s.createdAt) && isPendingSale(s)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data.sales, range.from, range.to],
  )
  const rangeRevenue = rangeSales.reduce((s, x) => s + x.total, 0)

  const openDeliveries = deliveries.filter(
    (d) => d.status !== 'livrée' && d.status !== 'non_livrée' && d.status !== 'annulée',
  )
  const rangeDeliveries = useMemo(
    () =>
      deliveries
        .filter((d) => inRange(d.createdAt))
        .slice()
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [deliveries, range.from, range.to],
  )
  const rangeOpenDeliveries = rangeDeliveries.filter(
    (d) => d.status !== 'livrée' && d.status !== 'non_livrée' && d.status !== 'annulée',
  )

  const rangeRecentSales = useMemo(
    () =>
      data.sales
        .filter((s) => s.status !== 'annulée' && inRange(s.createdAt))
        .slice()
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data.sales, range.from, range.to],
  )

  const periodLabel = isTodayRange
    ? 'aujourd’hui'
    : isSingleDay
      ? range.from
      : `${range.from} → ${range.to}`

  const cta = isLivreur ? (
    <Link to="/livraisons" className="btn btn-primary">
      <Truck size={16} /> Mes livraisons
    </Link>
  ) : isMagasinier ? (
    <Link to="/stock" className="btn btn-primary">
      <Package size={16} /> Gérer le stock
    </Link>
  ) : showSales ? (
    <Link to="/ventes" className="btn btn-primary">
      <ShoppingBag size={16} /> Nouvelle vente
    </Link>
  ) : null

  function applyPreset(kind: 'day' | 'week' | 'month' | 'quarter' | 'year') {
    const p = periodPreset(kind)
    setFrom(p.from)
    setTo(p.to)
  }

  return (
    <>
      <header className="topbar hero-brand">
        <div className="hero-brand-copy">
          <img className="hero-logo" src="/logo-eclat-plus.jpg" alt="Logo GEST-ECLAT+" width={112} height={112} />
          <h1 className="page-title">GEST-ECLAT+</h1>
          <p className="page-subtitle">
            ECLAT PLUS · {mode.title} — {todayLabel()}
          </p>
          <p className="muted" style={{ margin: 0, maxWidth: '36rem' }}>
            {mode.summary}
          </p>
        </div>
        {cta}
      </header>

      {!isLivreur && (
        <section className="panel" style={{ marginBottom: '1rem' }}>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="dashboard-from">Du</label>
              <input
                id="dashboard-from"
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                aria-label="Date de début"
              />
            </div>
            <div className="field">
              <label htmlFor="dashboard-to">Au</label>
              <input
                id="dashboard-to"
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                aria-label="Date de fin"
              />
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
                  <button key={k} type="button" className="chip" onClick={() => applyPreset(k)}>
                    {label}
                  </button>
                ))}
                {!isTodayRange && (
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => applyPreset('day')}>
                    Aujourd’hui
                  </button>
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      {isLivreur && livreurSituation ? (
        <section className="panel" style={{ marginBottom: '1rem' }}>
          <div className="panel-header">
            <h2 className="panel-title">Situation journalière</h2>
            <span className="muted" style={{ fontSize: '0.85rem' }}>
              {isTodaySituation ? todayLabel() : situationDay}
            </span>
          </div>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              gap: '0.5rem',
              marginBottom: '0.75rem',
            }}
          >
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setSituationDay((d) => shiftDayKey(d, -1))}
              aria-label="Jour précédent (situation)"
            >
              ‹
            </button>
            <input
              type="date"
              value={situationDay}
              onChange={(e) => {
                const next = e.target.value
                if (/^\d{4}-\d{2}-\d{2}$/.test(next)) setSituationDay(next)
              }}
              style={{ maxWidth: '11rem' }}
              aria-label="Date de la situation journalière"
            />
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setSituationDay((d) => shiftDayKey(d, 1))}
              aria-label="Jour suivant (situation)"
            >
              ›
            </button>
            {!isTodaySituation && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setSituationDay(todayKey())}
              >
                Aujourd’hui
              </button>
            )}
          </div>
          <section className="stats-row" style={{ marginBottom: 0 }}>
            <article className="stat">
              <div className="stat-label">Confirmées (hors frais)</div>
              <div className="stat-value">{formatMoney(livreurSituation.ventesCumul)}</div>
              <div className="stat-hint">{livreurSituation.confirmées.count} livré et payé</div>
            </article>
            <article className="stat">
              <div className="stat-label">Annulées</div>
              <div className="stat-value">{formatMoney(livreurSituation.annulées.salesTotal)}</div>
              <div className="stat-hint">{livreurSituation.annulées.count} course(s)</div>
            </article>
            <article className="stat">
              <div className="stat-label">Non livrées</div>
              <div className="stat-value">{formatMoney(livreurSituation.nonLivrées.salesTotal)}</div>
              <div className="stat-hint">
                {livreurSituation.nonLivrées.count} · reporté / ouvert / non livré
              </div>
            </article>
            <article className="stat">
              <div className="stat-label">Frais livraison</div>
              <div className="stat-value">{formatMoney(livreurSituation.fraisDeduits)}</div>
              <div className="stat-hint">sur confirmées · hors ventes</div>
            </article>
            <article className="stat">
              <div className="stat-label">Net après frais</div>
              <div className="stat-value">{formatMoney(livreurSituation.netAprèsFrais)}</div>
              <div className="stat-hint">
                encaissé {formatMoney(livreurSituation.encaisséClient)} −{' '}
                {formatMoney(livreurSituation.fraisDeduits)} frais
              </div>
            </article>
          </section>
        </section>
      ) : (
        <section className="stats-row">
          {showSales && (
            <article className="stat">
              <div className="stat-label">CA {isTodayRange ? 'du jour' : 'période'}</div>
              <div className="stat-value">{formatMoney(rangeRevenue)}</div>
              <div className="stat-hint">
                {rangeSales.length} payée(s)
                {rangePending.length > 0 ? ` · ${rangePending.length} en attente` : ''}
                {' · '}
                {periodLabel}
              </div>
            </article>
          )}
          {showStock && (
            <article className="stat">
              <div className="stat-label">Alertes stock bas</div>
              <div className="stat-value">{lowStockProducts.length}</div>
            </article>
          )}
          {showDeliveries && (
            <article className="stat">
              <div className="stat-label">
                {isTodayRange ? 'Livraisons ouvertes' : 'Livraisons période'}
              </div>
              <div className="stat-value">
                {isTodayRange ? openDeliveries.length : rangeDeliveries.length}
              </div>
              <div className="stat-hint">
                {isTodayRange
                  ? 'toutes statuts ouverts'
                  : `${rangeOpenDeliveries.length} ouverte(s) · ${periodLabel}`}
              </div>
            </article>
          )}
        </section>
      )}

      <div className="grid-2">
        {showStock && (
          <section className="panel">
            <div className="panel-header">
              <h2 className="panel-title">
                <AlertTriangle size={18} /> Stock bas
              </h2>
              <Link to="/stock" className="btn btn-secondary btn-sm">
                Gérer
              </Link>
            </div>
            {lowStockProducts.length === 0 ? (
              <p className="empty">Aucun produit sous le seuil.</p>
            ) : (
              <div className="alert-list">
                {lowStockProducts.map((p) => (
                  <div key={p.id} className="alert-item">
                    <div>
                      <div className="strong">{p.name}</div>
                      <div className="muted">{p.brand}</div>
                    </div>
                    <span className="badge badge-warn">
                      {p.quantity} {p.unit}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
        {showDeliveries && (
          <section className="panel">
            <div className="panel-header">
              <h2 className="panel-title">
                <Truck size={18} />{' '}
                {isLivreur
                  ? 'Mes courses'
                  : isTodayRange
                    ? 'Livraisons en cours'
                    : 'Livraisons de la période'}
              </h2>
              <Link to="/livraisons" className="btn btn-secondary btn-sm">
                Voir
              </Link>
            </div>
            {(isLivreur || isTodayRange ? openDeliveries : rangeDeliveries).length === 0 ? (
              <p className="empty">
                {isTodayRange || isLivreur
                  ? 'Pas de livraison ouverte.'
                  : 'Aucune livraison sur la période.'}
              </p>
            ) : (
              <div className="table-wrap">
                <table className="data">
                  <thead>
                    <tr>
                      <th>Client</th>
                      <th>Suivi</th>
                      <th>Statut</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(isLivreur || isTodayRange ? openDeliveries : rangeDeliveries)
                      .slice(0, 6)
                      .map((d) => (
                        <tr key={d.id}>
                          <td>{d.customerName}</td>
                          <td>{d.trackingCode}</td>
                          <td>
                            <span className="badge badge-info">{DELIVERY_STATUS_LABELS[d.status]}</span>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
      </div>

      {showSales && (
        <section className="panel" style={{ marginTop: '1rem' }}>
          <div className="panel-header">
            <h2 className="panel-title">
              <Package size={18} />{' '}
              {isTodayRange ? 'Dernières ventes' : `Ventes · ${periodLabel}`}
            </h2>
          </div>
          {rangeRecentSales.length === 0 ? (
            <p className="empty">Aucune vente sur la période.</p>
          ) : (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Heure</th>
                    <th>Articles</th>
                    <th>Statut</th>
                    <th>Total</th>
                  </tr>
                </thead>
                <tbody>
                  {rangeRecentSales.slice(0, 8).map((s) => (
                    <tr key={s.id} className={s.status === 'en_attente' ? 'row-pending' : undefined}>
                      <td>{formatTime(s.createdAt)}</td>
                      <td>{s.items.map((i) => `${i.quantity}× ${i.productName}`).join(', ')}</td>
                      <td>
                        <span className={`badge ${saleStatusBadgeClass(s.status)}`}>
                          {SALE_STATUS_LABELS[s.status]}
                        </span>
                      </td>
                      <td className="strong">{formatMoney(s.total, { suffix: false })}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </>
  )
}
