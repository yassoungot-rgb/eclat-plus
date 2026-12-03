import { Link } from 'react-router-dom'
import { AlertTriangle, Package, ShoppingBag, Truck } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { useBoutique } from '../lib/store'
import { formatMoney, formatTime, isSameDay, todayLabel } from '../lib/format'
import {
  DELIVERY_STATUS_LABELS,
  SALE_STATUS_LABELS,
  isCountedSale,
  isPendingSale,
  saleStatusBadgeClass,
} from '../types'

export function Dashboard() {
  const { user } = useAuth()
  const { data, lowStockProducts } = useBoutique()
  const isLivreur = user?.role === 'livreur'
  const deliveries = isLivreur
    ? data.deliveries.filter((d) => d.carrierId === user?.livreurId)
    : data.deliveries
  const todaySales = data.sales.filter((s) => isSameDay(s.createdAt) && isCountedSale(s))
  const todayPending = data.sales.filter((s) => isSameDay(s.createdAt) && isPendingSale(s))
  const todayRevenue = todaySales.reduce((s, x) => s + x.total, 0)
  const openDeliveries = deliveries.filter((d) => d.status !== 'livrée' && d.status !== 'annulée')
  const recentSales = data.sales.filter((s) => s.status !== 'annulée')

  return (
    <>
      <header className="topbar hero-brand">
        <div className="hero-brand-copy">
          <img className="hero-logo" src="/logo-eclat-plus.jpg" alt="Logo ECLAT PLUS" width={112} height={112} />
          <h1 className="page-title">ECLAT PLUS</h1>
          <p className="page-subtitle">Vue du jour — {todayLabel()}</p>
        </div>
        {isLivreur ? (
          <Link to="/livraisons" className="btn btn-primary"><Truck size={16} /> Mes livraisons</Link>
        ) : (
          <Link to="/ventes" className="btn btn-primary"><ShoppingBag size={16} /> Nouvelle vente</Link>
        )}
      </header>

      <section className="stats-row">
        {!isLivreur && (
          <>
            <article className="stat">
              <div className="stat-label">CA du jour</div>
              <div className="stat-value">{formatMoney(todayRevenue)}</div>
              <div className="stat-hint">
                {todaySales.length} payée(s)
                {todayPending.length > 0 ? ` · ${todayPending.length} en attente` : ''}
              </div>
            </article>
            <article className="stat">
              <div className="stat-label">Alertes stock bas</div>
              <div className="stat-value">{lowStockProducts.length}</div>
            </article>
          </>
        )}
        <article className="stat">
          <div className="stat-label">{isLivreur ? 'Mes livraisons ouvertes' : 'Livraisons ouvertes'}</div>
          <div className="stat-value">{openDeliveries.length}</div>
        </article>
      </section>

      <div className="grid-2">
        {!isLivreur && (
          <section className="panel">
            <div className="panel-header">
              <h2 className="panel-title"><AlertTriangle size={18} /> Stock bas</h2>
              <Link to="/stock" className="btn btn-secondary btn-sm">Gérer</Link>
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
                    <span className="badge badge-warn">{p.quantity} {p.unit}</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
        <section className="panel">
          <div className="panel-header">
            <h2 className="panel-title"><Truck size={18} /> {isLivreur ? 'Mes courses' : 'Livraisons en cours'}</h2>
            <Link to="/livraisons" className="btn btn-secondary btn-sm">Voir</Link>
          </div>
          {openDeliveries.length === 0 ? (
            <p className="empty">Pas de livraison ouverte.</p>
          ) : (
            <div className="table-wrap">
              <table className="data">
                <thead><tr><th>Client</th><th>Suivi</th><th>Statut</th></tr></thead>
                <tbody>
                  {openDeliveries.slice(0, 6).map((d) => (
                    <tr key={d.id}>
                      <td>{d.customerName}</td>
                      <td>{d.trackingCode}</td>
                      <td><span className="badge badge-info">{DELIVERY_STATUS_LABELS[d.status]}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {!isLivreur && (
        <section className="panel" style={{ marginTop: '1rem' }}>
          <div className="panel-header">
            <h2 className="panel-title"><Package size={18} /> Dernières ventes</h2>
          </div>
          {recentSales.length === 0 ? (
            <p className="empty">Aucune vente.</p>
          ) : (
            <div className="table-wrap">
              <table className="data">
                <thead><tr><th>Heure</th><th>Articles</th><th>Statut</th><th>Total</th></tr></thead>
                <tbody>
                  {recentSales.slice(0, 8).map((s) => (
                    <tr key={s.id} className={s.status === 'en_attente' ? 'row-pending' : undefined}>
                      <td>{formatTime(s.createdAt)}</td>
                      <td>{s.items.map((i) => `${i.quantity}× ${i.productName}`).join(', ')}</td>
                      <td><span className={`badge ${saleStatusBadgeClass(s.status)}`}>{SALE_STATUS_LABELS[s.status]}</span></td>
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
