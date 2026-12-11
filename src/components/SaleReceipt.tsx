import { Printer } from 'lucide-react'
import { format, parseISO } from 'date-fns'
import { fr } from 'date-fns/locale'
import { formatMoney } from '../lib/format'
import { PAYMENT_LABELS, SALE_STATUS_LABELS, type Sale } from '../types'

export function SaleReceipt({ sale, onClose }: { sale: Sale; onClose: () => void }) {
  const when = parseISO(sale.createdAt)
  // sales.total excludes the fee once a delivery is validated, so the receipt rebuilds it from parts.
  const saleAmount = Math.max(0, (Number(sale.subtotal) || 0) - (Number(sale.reduction) || 0))
  const deliveryFee = Math.max(0, Number(sale.deliveryFee) || 0)
  const hasDelivery = sale.withDelivery || deliveryFee > 0
  return (
    <div className="modal-backdrop receipt-backdrop" role="presentation">
      <div className="modal receipt-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div className="receipt-sheet" id="sale-receipt">
          <img className="receipt-watermark" src="/logo-eclat-plus.jpg" alt="" aria-hidden />
          <div className="receipt-brand">
            <img src="/logo-eclat-plus.jpg" alt="" width={64} height={64} />
            <div>
              <div className="receipt-title">ECLAT PLUS</div>
              <div className="receipt-tag">Boutique cosmétique</div>
            </div>
          </div>
          <h2 className="receipt-heading">Reçu de vente</h2>
          {sale.status === 'annulée' && (
            <p className="receipt-cancelled">{SALE_STATUS_LABELS.annulée}</p>
          )}
          {sale.status === 'en_attente' && (
            <p className="receipt-pending">
              {SALE_STATUS_LABELS.en_attente}
              <span className="receipt-pending-hint">
                Hors CA jusqu’à statut « Livré et payé ». Puis CA à la date de cette vente.
              </span>
            </p>
          )}
          <div className="receipt-meta">
            <div><span>N° reçu</span><strong>{sale.id}</strong></div>
            <div><span>Date</span><strong>{format(when, 'EEEE d MMMM yyyy', { locale: fr })}</strong></div>
            <div><span>Heure</span><strong>{format(when, 'HH:mm:ss')}</strong></div>
            <div><span>Vendeur</span><strong>{sale.sellerName || '—'}</strong></div>
            {sale.customerName && <div><span>Client</span><strong>{sale.customerName}</strong></div>}
            <div>
              <span>Paiement</span>
              <strong>{PAYMENT_LABELS[sale.paymentMethod] || sale.paymentMethod}</strong>
            </div>
          </div>
          <table className="receipt-table">
            <thead>
              <tr><th>Article</th><th>Qté</th><th>P.U.</th><th>Total</th></tr>
            </thead>
            <tbody>
              {sale.items.map((item, idx) => (
                <tr key={`${item.productId}-${idx}`}>
                  <td>{item.productName}</td>
                  <td>{item.quantity}</td>
                  <td>{formatMoney(item.unitPrice)}</td>
                  <td>{formatMoney(item.lineTotal)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="receipt-totals">
            <div><span>Sous-total</span><strong>{formatMoney(sale.subtotal)}</strong></div>
            {(sale.reduction || 0) > 0 && (
              <div><span>Réduction</span><strong>− {formatMoney(sale.reduction)}</strong></div>
            )}
            <div><span>Montant vente</span><strong>{formatMoney(saleAmount)}</strong></div>
            {hasDelivery && (
              <div><span>Frais de livraison</span><strong>+ {formatMoney(deliveryFee)}</strong></div>
            )}
            <div className="receipt-total-final">
              <span>{hasDelivery ? 'Total (vente + livraison)' : 'Total à payer'}</span>
              <strong>{formatMoney(saleAmount + deliveryFee)}</strong>
            </div>
          </div>
          <p className="receipt-thanks">Merci pour votre achat chez ECLAT PLUS</p>
        </div>
        <div className="modal-actions no-print">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Fermer</button>
          {sale.status === 'annulée' ? (
            <p className="muted" style={{ margin: 0, fontSize: '0.85rem' }}>
              Reçu non imprimable — vente annulée.
            </p>
          ) : (
            <button type="button" className="btn btn-primary" onClick={() => window.print()}>
              <Printer size={16} /> Imprimer
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
