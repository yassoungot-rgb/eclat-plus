import { useMemo, useState } from 'react'
import { format, parseISO, startOfDay, endOfDay, isWithinInterval } from 'date-fns'
import { fr } from 'date-fns/locale'
import { useBoutique } from '../lib/store'
import { formatMoney, formatTime } from '../lib/format'
import {
  DELIVERY_STATUS_LABELS,
  PAYMENT_LABELS,
  SALE_STATUS_LABELS,
  isCountedSale,
  isPendingSale,
  saleStatusBadgeClass,
} from '../types'

export function Reports() {
  const { data } = useBoutique()
  const [day, setDay] = useState(() => format(new Date(), 'yyyy-MM-dd'))

  const report = useMemo(() => {
    const selected = parseISO(day)
    const range = { start: startOfDay(selected), end: endOfDay(selected) }
    const inDay = (iso: string) => isWithinInterval(parseISO(iso), range)
    const salesAll = data.sales.filter((s) => inDay(s.createdAt))
    const sales = salesAll.filter(isCountedSale)
    const pendingSales = salesAll.filter(isPendingSale)
    const cancelledSales = salesAll.filter((s) => s.status === 'annulée')
    const revenue = sales.reduce((sum, s) => sum + s.total, 0)
    const pendingAmount = pendingSales.reduce((sum, s) => sum + s.total, 0)
    const unitsSold = sales.reduce((sum, s) => sum + s.items.reduce((a, i) => a + i.quantity, 0), 0)
    const byPayment = sales.reduce((acc, s) => {
      acc[s.paymentMethod] = (acc[s.paymentMethod] || 0) + s.total
      return acc
    }, {} as Record<string, number>)
    const deliveries = data.deliveries.filter((d) => inDay(d.createdAt))
    const movements = data.movements.filter((m) => inDay(m.createdAt))
    return { sales, pendingSales, cancelledSales, revenue, pendingAmount, unitsSold, byPayment, deliveries, movements, selected }
  }, [data, day])

  return (
    <>
      <header className="topbar">
        <div>
          <h1 className="page-title">Rapports</h1>
          <p className="page-subtitle">{format(report.selected, 'EEEE d MMMM yyyy', { locale: fr })}</p>
        </div>
        <input type="date" className="search" value={day} onChange={(e) => setDay(e.target.value)} />
      </header>
      <section className="stats-row">
        <article className="stat">
          <div className="stat-label">Chiffre d’affaires</div>
          <div className="stat-value">{formatMoney(report.revenue)}</div>
          <div className="stat-hint">{report.sales.length} payée(s) · date de création</div>
        </article>
        <article className="stat">
          <div className="stat-label">En attente</div>
          <div className="stat-value">{formatMoney(report.pendingAmount)}</div>
          <div className="stat-hint">{report.pendingSales.length} hors CA</div>
        </article>
        <article className="stat">
          <div className="stat-label">Unités vendues</div>
          <div className="stat-value">{report.unitsSold}</div>
        </article>
        <article className="stat">
          <div className="stat-label">Livraisons</div>
          <div className="stat-value">{report.deliveries.length}</div>
        </article>
      </section>
      <div className="grid-2">
        <section className="panel">
          <h2 className="panel-title">Ventes du jour</h2>
          <div className="table-wrap">
            <table className="data">
              <thead><tr><th>Heure</th><th>Détail</th><th>Statut</th><th>Total</th></tr></thead>
              <tbody>
                {[...report.sales, ...report.pendingSales, ...report.cancelledSales].map((s) => (
                  <tr key={s.id} className={s.status === 'annulée' ? 'row-cancelled' : s.status === 'en_attente' ? 'row-pending' : undefined}>
                    <td>{formatTime(s.createdAt)}</td>
                    <td>{s.items.map((i) => `${i.quantity}× ${i.productName}`).join(', ')}</td>
                    <td><span className={`badge ${saleStatusBadgeClass(s.status)}`}>{SALE_STATUS_LABELS[s.status]}</span></td>
                    <td className="strong">{formatMoney(s.total, { suffix: false })}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {Object.keys(report.byPayment).length > 0 && (
            <div className="chips" style={{ marginTop: '1rem' }}>
              {Object.entries(report.byPayment).map(([m, amount]) => (
                <span key={m} className="badge badge-ok">
                  {PAYMENT_LABELS[m as keyof typeof PAYMENT_LABELS] || m}: {formatMoney(amount)}
                </span>
              ))}
            </div>
          )}
        </section>
        <section className="panel">
          <h2 className="panel-title">Livraisons</h2>
          <div className="table-wrap">
            <table className="data">
              <thead><tr><th>Suivi</th><th>Client</th><th>Statut</th><th>Total</th></tr></thead>
              <tbody>
                {report.deliveries.map((d) => (
                  <tr key={d.id}>
                    <td>{d.trackingCode}</td>
                    <td>{d.customerName}</td>
                    <td>{DELIVERY_STATUS_LABELS[d.status]}</td>
                    <td>{formatMoney(d.total, { suffix: false })}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted" style={{ marginTop: '1rem' }}>{report.movements.length} mouvement(s) stock</p>
        </section>
      </div>
    </>
  )
}
