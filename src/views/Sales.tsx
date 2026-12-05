import { useMemo, useState, type FormEvent } from 'react'
import { Ban, Plus, Receipt, Trash2 } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { useBoutique } from '../lib/store'
import { formatMoney, formatDate, formatTime } from '../lib/format'
import {
  CI_PHONE_HINT,
  CI_PHONE_LENGTH,
  CI_PHONE_PATTERN,
  ciPhoneError,
  normalizeCiPhone,
} from '../lib/phone'
import {
  PAYMENT_LABELS,
  SALE_STATUS_LABELS,
  saleStatusBadgeClass,
  type Sale,
} from '../types'
import { SaleReceipt } from '../components/SaleReceipt'
import { SuperAdminPasswordModal } from '../components/SuperAdminPasswordModal'
import { Toast } from '../components/Toast'

export function Sales() {
  const { user } = useAuth()
  const { data, recordSale, cancelSale, activeLivreurs } = useBoutique()
  const isSuperAdmin = user?.role === 'superadmin'
  const isCashier = user?.role === 'vendeur'
  const [lines, setLines] = useState([{ productId: '', quantity: 1 }])
  const [paymentMethod, setPaymentMethod] = useState<Sale['paymentMethod']>('espèces')
  const [reduction, setReduction] = useState(0)
  const [customerName, setCustomerName] = useState('')
  const [note, setNote] = useState('')
  const [withDelivery, setWithDelivery] = useState(false)
  const [phone, setPhone] = useState('')
  const [address, setAddress] = useState('')
  const [city, setCity] = useState('Abidjan')
  const [carrierId, setCarrierId] = useState('')
  const [deliveryFee, setDeliveryFee] = useState(0)
  const [toast, setToast] = useState<string | null>(null)
  const [receiptSale, setReceiptSale] = useState<Sale | null>(null)
  const [saleQuery, setSaleQuery] = useState('')
  const [cancelTarget, setCancelTarget] = useState<Sale | null>(null)

  const previewSubtotal = lines.reduce((sum, line) => {
    const p = data.products.find((x) => x.id === line.productId)
    return p ? sum + p.price * (line.quantity || 0) : sum
  }, 0)
  const previewReduction = Math.min(Math.max(0, reduction || 0), previewSubtotal)
  const previewDeliveryFee = withDelivery ? Math.max(0, deliveryFee || 0) : 0
  const previewTotal = Math.max(0, previewSubtotal - previewReduction) + previewDeliveryFee

  const salesTable = useMemo(() => {
    const sorted = [...data.sales].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    )
    const q = saleQuery.trim().toLowerCase()
    if (!q) return sorted
    return sorted.filter((s) =>
      [s.id, s.customerName, s.sellerName, ...s.items.map((i) => i.productName)]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q),
    )
  }, [data.sales, saleQuery])

  function flash(msg: string) {
    setToast(msg)
    window.setTimeout(() => setToast(null), 2800)
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    const customerPhone = normalizeCiPhone(phone)
    if (withDelivery) {
      const err = ciPhoneError(customerPhone, 'Le téléphone', { required: true })
      if (err) return flash(err)
    }
    const result = await recordSale({
      items: lines.filter((l) => l.productId).map((l) => ({ productId: l.productId, quantity: l.quantity })),
      paymentMethod,
      reduction,
      customerName,
      note,
      sellerId: user?.id,
      sellerName: user?.name,
      createDelivery: withDelivery
        ? { customerPhone, address, city, carrierId, deliveryFee }
        : undefined,
    })
    if (result.ok === false) { flash(result.error); return }
    setReceiptSale(result.sale)
    flash(
      result.sale.status === 'en_attente'
        ? `Vente ${result.sale.id} — hors CA jusqu’à « Livré et payé ».`
        : `Vente ${result.sale.id} payée.`,
    )
    setLines([{ productId: '', quantity: 1 }])
    setReduction(0)
    setCustomerName('')
    setNote('')
    setWithDelivery(false)
    setPhone('')
    setAddress('')
    setCity('Abidjan')
    setCarrierId('')
    setDeliveryFee(0)
  }

  return (
    <>
      <header className="topbar">
        <div>
          <h1 className="page-title">Ventes</h1>
          <p className="page-subtitle">
            Avec livraison : CA après statut « Livré et payé » (date de création de la vente)
          </p>
        </div>
      </header>

      <section className="panel" style={{ marginBottom: '1rem' }}>
        <div className="panel-header">
          <h2 className="panel-title">Nouvelle vente</h2>
          <span className="strong">{formatMoney(previewTotal)}</span>
        </div>
        <form onSubmit={onSubmit}>
          <div className="line-builder" style={{ marginBottom: '1rem' }}>
            {lines.map((line, idx) => (
              <div className="line-row" key={idx}>
                <select
                  required
                  value={line.productId}
                  onChange={(e) => {
                    const next = [...lines]
                    next[idx] = { ...line, productId: e.target.value }
                    setLines(next)
                  }}
                >
                  <option value="">Produit…</option>
                  {data.products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.quantity}) — {formatMoney(p.price)}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  required
                  value={line.quantity}
                  onChange={(e) => {
                    const next = [...lines]
                    next[idx] = { ...line, quantity: Number(e.target.value) }
                    setLines(next)
                  }}
                />
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={lines.length === 1}
                  onClick={() => setLines(lines.filter((_, i) => i !== idx))}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setLines([...lines, { productId: '', quantity: 1 }])}
            >
              <Plus size={14} /> Ligne
            </button>
          </div>

          <div className="form-grid">
            <div className="field">
              <label>Mode de paiement</label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as Sale['paymentMethod'])}
              >
                {(Object.keys(PAYMENT_LABELS) as Sale['paymentMethod'][]).map((k) => (
                  <option key={k} value={k}>{PAYMENT_LABELS[k]}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>Client</label>
              <input value={customerName} onChange={(e) => setCustomerName(e.target.value)} />
            </div>
            <div className="field">
              <label>Réduction (FCFA)</label>
              <input type="number" min={0} value={reduction} onChange={(e) => setReduction(Number(e.target.value) || 0)} />
            </div>
            <div className="field full">
              <label>Note</label>
              <input value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
          </div>

          <label className="checkbox-row" style={{ marginTop: '1rem' }}>
            <input
              type="checkbox"
              checked={withDelivery}
              onChange={(e) => {
                const next = e.target.checked
                setWithDelivery(next)
                if (next) setPaymentMethod('payer_livraison')
                else if (paymentMethod === 'payer_livraison') setPaymentMethod('espèces')
              }}
            />
            Créer une livraison (vente en attente jusqu’à « Livré et payé »)
          </label>

          {withDelivery && (
            <div className="form-grid" style={{ marginTop: '0.85rem' }}>
              <div className="field">
                <label>Téléphone</label>
                <input
                  required
                  inputMode="numeric"
                  pattern={CI_PHONE_PATTERN}
                  maxLength={CI_PHONE_LENGTH}
                  value={phone}
                  onChange={(e) => setPhone(normalizeCiPhone(e.target.value))}
                  placeholder="0700000000"
                  title={CI_PHONE_HINT}
                />
                <span className="field-hint">{CI_PHONE_HINT}</span>
              </div>
              <div className="field">
                <label>Ville</label>
                <input required value={city} onChange={(e) => setCity(e.target.value)} />
              </div>
              <div className="field full">
                <label>Adresse</label>
                <input required value={address} onChange={(e) => setAddress(e.target.value)} />
              </div>
              <div className="field">
                <label>Livreur</label>
                <select required value={carrierId} onChange={(e) => setCarrierId(e.target.value)}>
                  <option value="">Choisir…</option>
                  {activeLivreurs.map((l) => (
                    <option key={l.id} value={l.id}>{l.name}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Coût livraison (FCFA)</label>
                <input type="number" min={0} required value={deliveryFee} onChange={(e) => setDeliveryFee(Number(e.target.value) || 0)} />
              </div>
            </div>
          )}

          <div className="modal-actions">
            <button type="submit" className="btn btn-primary">Enregistrer la vente</button>
          </div>
        </form>
      </section>

      <section className="panel">
        <div className="panel-header">
          <h2 className="panel-title">Table des ventes ({data.sales.length})</h2>
          <input className="search" placeholder="Rechercher…" value={saleQuery} onChange={(e) => setSaleQuery(e.target.value)} />
        </div>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>N°</th><th>Date</th><th>Heure</th><th>Articles</th><th>Total</th><th>Statut</th><th></th>
              </tr>
            </thead>
            <tbody>
              {salesTable.map((s) => (
                <tr
                  key={s.id}
                  className={
                    s.status === 'annulée' ? 'row-cancelled' : s.status === 'en_attente' ? 'row-pending' : undefined
                  }
                >
                  <td className="strong">{s.id}</td>
                  <td>{formatDate(s.createdAt)}</td>
                  <td>{formatTime(s.createdAt)}</td>
                  <td>{s.items.map((i) => `${i.quantity}× ${i.productName}`).join(', ')}</td>
                  <td className="strong">{formatMoney(s.total)}</td>
                  <td>
                    <span className={`badge ${saleStatusBadgeClass(s.status)}`}>
                      {SALE_STATUS_LABELS[s.status]}
                    </span>
                  </td>
                  <td>
                    <div className="row-actions">
                      {/* Caissière: no receipt on cancelled sales (cannot print / reopen as paid). */}
                      {!(isCashier && s.status === 'annulée') && (
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setReceiptSale(s)}>
                          <Receipt size={14} /> Reçu
                        </button>
                      )}
                      {isSuperAdmin && s.status !== 'annulée' && (
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={() => setCancelTarget(s)}
                        >
                          <Ban size={14} /> Annuler
                        </button>
                      )}
                      {s.status === 'annulée' && (
                        <span className="muted" style={{ fontSize: '0.75rem' }}>
                          Verrouillée
                        </span>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {receiptSale && <SaleReceipt sale={receiptSale} onClose={() => setReceiptSale(null)} />}
      {cancelTarget && (
        <SuperAdminPasswordModal
          title={`Annuler ${cancelTarget.id}`}
          message="Cette vente sera verrouillée (ligne rouge) et les quantités seront remises en stock. Confirmez avec votre mot de passe Super Admin."
          confirmLabel="Annuler la vente"
          onCancel={() => setCancelTarget(null)}
          onConfirm={async (password) => {
            const r = await cancelSale(cancelTarget.id, password)
            if (!r.ok) throw new Error(r.error)
            const units = cancelTarget.items.reduce((sum, i) => sum + i.quantity, 0)
            flash(
              `Vente ${cancelTarget.id} annulée — ${units} article(s) remis en stock.`,
            )
            setCancelTarget(null)
          }}
        />
      )}
      <Toast message={toast} />
    </>
  )
}
