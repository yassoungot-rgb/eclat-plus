import { useMemo, useState, type FormEvent } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { useBoutique } from '../lib/store'
import { formatMoney, formatDateTime } from '../lib/format'
import {
  CI_PHONE_HINT,
  CI_PHONE_LENGTH,
  CI_PHONE_PATTERN,
  ciPhoneError,
  normalizeCiPhone,
} from '../lib/phone'
import {
  DELIVERY_STATUS_LABELS,
  SALE_STATUS_LABELS,
  saleStatusBadgeClass,
  type DeliveryStatus,
} from '../types'
import { Toast } from '../components/Toast'
import { Modal } from '../components/Modal'
import { SuperAdminPasswordModal } from '../components/SuperAdminPasswordModal'
import type { Delivery } from '../types'

const statuses = Object.keys(DELIVERY_STATUS_LABELS) as DeliveryStatus[]

export function Deliveries() {
  const { user } = useAuth()
  const { data, addDelivery, updateDeliveryStatus, confirmDeliveryPayment, activeLivreurs } =
    useBoutique()
  const isLivreur = user?.role === 'livreur'
  const isSuperAdmin = user?.role === 'superadmin'
  const canEditStatus =
    user?.role === 'livreur' || user?.role === 'admin' || user?.role === 'superadmin'
  const canConfirmPayment = canEditStatus
  const [filter, setFilter] = useState<DeliveryStatus | 'all'>('all')
  const [showForm, setShowForm] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [customerName, setCustomerName] = useState('')
  const [phone, setPhone] = useState('')
  const [address, setAddress] = useState('')
  const [city, setCity] = useState('Abidjan')
  const [carrierId, setCarrierId] = useState('')
  const [note, setNote] = useState('')
  const [lines, setLines] = useState([{ productId: '', quantity: 1 }])
  const [unlockTarget, setUnlockTarget] = useState<{ delivery: Delivery; status: DeliveryStatus } | null>(
    null,
  )

  const salesById = useMemo(() => new Map(data.sales.map((s) => [s.id, s])), [data.sales])

  const myDeliveries = useMemo(() => {
    if (!isLivreur) return data.deliveries
    return data.deliveries.filter((d) => d.carrierId === user?.livreurId)
  }, [data.deliveries, isLivreur, user?.livreurId])

  const filtered = useMemo(
    () => (filter === 'all' ? myDeliveries : myDeliveries.filter((d) => d.status === filter)),
    [myDeliveries, filter],
  )

  function flash(msg: string) {
    setToast(msg)
    window.setTimeout(() => setToast(null), 2800)
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    const customerPhone = normalizeCiPhone(phone)
    const err = ciPhoneError(customerPhone, 'Le téléphone', { required: true })
    if (err) return flash(err)
    const result = await addDelivery({
      customerName,
      customerPhone,
      address,
      city,
      carrierId,
      note,
      items: lines.filter((l) => l.productId).map((l) => ({ productId: l.productId, quantity: l.quantity })),
    })
    if (result.ok === false) { flash(result.error); return }
    flash(`Livraison ${result.delivery.trackingCode} créée.`)
    setShowForm(false)
  }

  return (
    <>
      <header className="topbar">
        <div>
          <h1 className="page-title">Livraisons</h1>
          <p className="page-subtitle">
            {isLivreur
              ? 'Vos courses — « Livré et payé » marque aussi la vente comme payée'
              : 'Suivi ECLAT PLUS · « Livré et payé » passe la vente de « en attente » à « Payée »'}
          </p>
        </div>
        {!isLivreur && (
          <button type="button" className="btn btn-primary" onClick={() => setShowForm(true)}>
            <Plus size={16} /> Nouvelle livraison
          </button>
        )}
      </header>

      <section className="panel">
        <div className="chips" style={{ marginBottom: '1rem' }}>
          <button type="button" className={`chip${filter === 'all' ? ' active' : ''}`} onClick={() => setFilter('all')}>
            Toutes
          </button>
          {statuses.map((s) => (
            <button
              key={s}
              type="button"
              className={`chip${filter === s ? ' active' : ''}`}
              onClick={() => setFilter(s)}
            >
              {DELIVERY_STATUS_LABELS[s]}
            </button>
          ))}
        </div>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Suivi</th><th>Client</th><th>Total</th><th>Statut course</th><th>Paiement vente</th><th>Créée</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr><td colSpan={6} className="empty">Aucune livraison.</td></tr>
              ) : (
                filtered.map((d) => {
                  const sale = d.saleId ? salesById.get(d.saleId) : undefined
                  const locked = d.status === 'annulée' || sale?.status === 'annulée'
                  const awaiting = sale?.status === 'en_attente' && d.status !== 'annulée'
                  const statusLockedForUser = d.status === 'annulée' && !isSuperAdmin
                  return (
                    <tr
                      key={d.id}
                      className={
                        locked ? 'row-cancelled' : awaiting ? 'row-pending' : undefined
                      }
                    >
                      <td>
                        <div className="strong">{d.trackingCode}</div>
                        <div className="muted" style={{ fontSize: '0.8rem' }}>
                          {d.carrier || '—'}{sale ? ` · ${sale.id}` : ''}
                        </div>
                      </td>
                      <td>
                        <div>{d.customerName}</div>
                        <div className="muted" style={{ fontSize: '0.8rem' }}>
                          {d.customerPhone || d.city || '—'}
                        </div>
                      </td>
                      <td className="strong">{formatMoney(d.total)}</td>
                      <td>
                        {canEditStatus && !statusLockedForUser ? (
                          <select
                            className="status-select"
                            value={d.status}
                            onChange={async (e) => {
                              const status = e.target.value as DeliveryStatus
                              if (status === d.status) return
                              if (d.status === 'annulée' && status !== 'annulée') {
                                setUnlockTarget({ delivery: d, status })
                                return
                              }
                              if (status === 'annulée') {
                                if (
                                  !confirm(
                                    'Annuler cette livraison ? La vente liée passera en rouge et sera verrouillée.',
                                  )
                                ) {
                                  e.target.value = d.status
                                  return
                                }
                              }
                              const r = await updateDeliveryStatus(d.id, status)
                              if (r.ok === false) {
                                e.target.value = d.status
                                flash(r.error)
                                return
                              }
                              flash(
                                status === 'annulée' && r.sale
                                  ? `Livraison annulée — vente ${r.sale.id} verrouillée.`
                                  : status === 'livrée' && r.sale?.status === 'payée'
                                    ? `Livré et payé — vente ${r.sale.id} passée en Payée.`
                                    : 'Statut mis à jour.',
                              )
                            }}
                          >
                            {statuses.map((s) => (
                              <option key={s} value={s}>
                                {DELIVERY_STATUS_LABELS[s]}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className={`badge ${locked ? 'badge-danger' : 'badge-info'}`}>
                            {DELIVERY_STATUS_LABELS[d.status]}
                            {statusLockedForUser ? ' · verrouillée' : ''}
                          </span>
                        )}
                      </td>
                      <td>
                        {sale ? (
                          <>
                            <span className={`badge ${saleStatusBadgeClass(sale.status)}`}>
                              {SALE_STATUS_LABELS[sale.status]}
                            </span>
                            {awaiting && canConfirmPayment && (
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                style={{ marginTop: 6, display: 'block' }}
                                onClick={async () => {
                                  const r = await confirmDeliveryPayment(d.id)
                                  if (r.ok === false) {
                                    flash(r.error)
                                    return
                                  }
                                  flash(`Paiement confirmé — vente ${sale.id} payée.`)
                                }}
                              >
                                Confirmer paiement
                              </button>
                            )}
                            {awaiting && !canConfirmPayment && (
                              <div className="muted" style={{ fontSize: '0.75rem', marginTop: 4 }}>
                                Paiement à confirmer par le livreur ou un gérant
                              </div>
                            )}
                          </>
                        ) : (
                          <span className="muted">Sans vente</span>
                        )}
                      </td>
                      <td>{formatDateTime(d.createdAt)}</td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {showForm && (
        <Modal title="Nouvelle livraison" onClose={() => setShowForm(false)} wide>
          <form onSubmit={onSubmit}>
            <div className="form-grid">
              <div className="field"><label>Client</label><input required value={customerName} onChange={(e) => setCustomerName(e.target.value)} /></div>
              <div className="field">
                <label>Téléphone</label>
                <input required pattern={CI_PHONE_PATTERN} maxLength={CI_PHONE_LENGTH} value={phone} onChange={(e) => setPhone(normalizeCiPhone(e.target.value))} title={CI_PHONE_HINT} />
              </div>
              <div className="field"><label>Ville</label><input required value={city} onChange={(e) => setCity(e.target.value)} /></div>
              <div className="field">
                <label>Livreur</label>
                <select required value={carrierId} onChange={(e) => setCarrierId(e.target.value)}>
                  <option value="">Choisir…</option>
                  {activeLivreurs.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                </select>
              </div>
              <div className="field full"><label>Adresse</label><input required value={address} onChange={(e) => setAddress(e.target.value)} /></div>
              <div className="field full"><label>Note</label><input value={note} onChange={(e) => setNote(e.target.value)} /></div>
            </div>
            <div className="line-builder" style={{ marginTop: '1rem' }}>
              {lines.map((line, idx) => (
                <div className="line-row" key={idx}>
                  <select required value={line.productId} onChange={(e) => {
                    const next = [...lines]; next[idx] = { ...line, productId: e.target.value }; setLines(next)
                  }}>
                    <option value="">Produit…</option>
                    {data.products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                  <input type="number" min={1} required value={line.quantity} onChange={(e) => {
                    const next = [...lines]; next[idx] = { ...line, quantity: Number(e.target.value) }; setLines(next)
                  }} />
                  <button type="button" className="btn btn-ghost btn-sm" disabled={lines.length === 1} onClick={() => setLines(lines.filter((_, i) => i !== idx))}>
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setLines([...lines, { productId: '', quantity: 1 }])}>
                <Plus size={14} /> Ligne
              </button>
            </div>
            <div className="modal-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setShowForm(false)}>Annuler</button>
              <button type="submit" className="btn btn-primary">Créer</button>
            </div>
          </form>
        </Modal>
      )}
      {unlockTarget && (
        <SuperAdminPasswordModal
          title="Déverrouiller la livraison"
          message="Cette livraison (et sa vente) est annulée. Confirmez avec votre mot de passe Super Admin pour modifier le statut."
          confirmLabel="Déverrouiller"
          onCancel={() => setUnlockTarget(null)}
          onConfirm={async (password) => {
            const r = await updateDeliveryStatus(
              unlockTarget.delivery.id,
              unlockTarget.status,
              password,
            )
            if (!r.ok) throw new Error(r.error)
            flash('Statut mis à jour.')
            setUnlockTarget(null)
          }}
        />
      )}
      <Toast message={toast} />
    </>
  )
}
