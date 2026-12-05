import { Link } from 'react-router-dom'
import { AlertTriangle, Package, ShoppingBag, Truck } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { useBoutique } from '../lib/store'
import { ROLE_ACCESS_MODES } from '../lib/roles'
import { formatMoney, formatTime, isSameDay, todayLabel } from '../lib/format'
import {
  DELIVERY_STATUS_LABELS,
  SALE_STATUS_LABELS,
  isCountedSale,
  isPendingSale,
  saleStatusBadgeClass,
} from '../types'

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

  const deliveries = isLivreur
    ? data.deliveries.filter((d) => d.carrierId === user?.livreurId)
    : data.deliveries
  const todaySales = data.sales.filter((s) => isSameDay(s.createdAt) && isCountedSale(s))
  const todayPending = data.sales.filter((s) => isSameDay(s.createdAt) && isPendingSale(s))
  const todayRevenue = todaySales.reduce((s, x) => s + x.total, 0)
  const openDeliveries = deliveries.filter(
    (d) => d.status !== 'livrée' && d.status !== 'non_livrée' && d.status !== 'annulée',
  )
  const recentSales = data.sales.filter((s) => s.status !== 'annulée')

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

      <section className="stats-row">
        {showSales && (
          <article className="stat">
            <div className="stat-label">CA du jour</div>
            <div className="stat-value">{formatMoney(todayRevenue)}</div>
            <div className="stat-hint">
              {todaySales.length} payée(s)
              {todayPending.length > 0 ? ` · ${todayPending.length} en attente` : ''}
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
            <div className="stat-label">{isLivreur ? 'Mes livraisons ouvertes' : 'Livraisons ouvertes'}</div>
            <div className="stat-value">{openDeliveries.length}</div>
          </article>
        )}
      </section>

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
                <Truck size={18} /> {isLivreur ? 'Mes courses' : 'Livraisons en cours'}
              </h2>
              <Link to="/livraisons" className="btn btn-secondary btn-sm">
                Voir
              </Link>
            </div>
            {openDeliveries.length === 0 ? (
              <p className="empty">Pas de livraison ouverte.</p>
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
                    {openDeliveries.slice(0, 6).map((d) => (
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
              <Package size={18} /> Dernières ventes
            </h2>
          </div>
          {recentSales.length === 0 ? (
            <p className="empty">Aucune vente.</p>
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
                  {recentSales.slice(0, 8).map((s) => (
                    <tr key={s.id} className={s.status === 'en_attente' ? 'row-pending' : undefined}>
                      <td>{formatTime(s.createdAt)}</td>
                      <td>{s.items.map((i) => `${i.quantity}× ${i.productName}`).join(', ')}</td>
                      <td>
                        <span className={`badge ${saleStatusBadgeClass(s.status)}`}>
                          {SALE_STATUS_LABELS[s.status]}
                        </span>
                      </td>
                      <td className="strong">{formatMoney(s.total)}</td>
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
