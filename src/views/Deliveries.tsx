import { useMemo, useState, type FormEvent } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { useBoutique } from '../lib/store'
import { formatMoney, formatDateTime, todayLabel } from '../lib/format'
import {
  computeLivreurSituationDuJour,
  shiftDayKey,
  todayKey,
  validationDayKey,
} from '../../lib/livreur-situation'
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
  saleAmountFor,
  saleStatusBadgeClass,
  type DeliveryStatus,
} from '../types'
import { COURIER_SETTLEMENT_LABELS, type CourierSettlementStatus } from '../lib/finance'
import { api } from '../lib/api'
import { Toast } from '../components/Toast'
import { Modal } from '../components/Modal'
import { SuperAdminPasswordModal } from '../components/SuperAdminPasswordModal'
import type { Delivery } from '../types'

const statuses = Object.keys(DELIVERY_STATUS_LABELS) as DeliveryStatus[]
/** Livreurs may pick progression statuses; cancel stays management-only. */
const LIVREUR_STATUS_LABELS: Partial<Record<DeliveryStatus, string>> = {
  livrée: 'Livré et payé',
  annulée: 'Annulé',
  en_transit: 'Reporté',
}

const livreurStatuses = ([
  'livrée',
  'annulée',
  'en_transit',
] as DeliveryStatus[])

export function Deliveries() {
  const { user } = useAuth()
  const { data, addDelivery, updateDeliveryStatus, confirmDeliveryPayment, activeLivreurs, refresh } =
    useBoutique()
  const isLivreur = user?.role === 'livreur'
  const isSuperAdmin = user?.role === 'superadmin'
  /** In-table status edits: gérants only. Livreurs validate outside the table. */
  const canEditStatusInTable = user?.role === 'admin' || user?.role === 'superadmin'
  const canConfirmPayment = canEditStatusInTable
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
  const [validatingId, setValidatingId] = useState<string | null>(null)
  const [livreurDraftStatus, setLivreurDraftStatus] = useState<Record<string, DeliveryStatus>>({})
  const [costTarget, setCostTarget] = useState<Delivery | null>(null)
  const [courierCost, setCourierCost] = useState(0)
  const [extraFees, setExtraFees] = useState(0)
  const [courierSettlement, setCourierSettlement] = useState<CourierSettlementStatus>('non_réglé')
  const [situationDay, setSituationDay] = useState(todayKey)
  const [validatedDay, setValidatedDay] = useState(todayKey)

  const salesById = useMemo(() => new Map(data.sales.map((s) => [s.id, s])), [data.sales])

  const myDeliveries = useMemo(() => {
    if (!isLivreur) return data.deliveries
    return data.deliveries.filter((d) => d.carrierId === user?.livreurId)
  }, [data.deliveries, isLivreur, user?.livreurId])

  /** Open courses the livreur can still update (locked after final statuses). */
  const livreurPending = useMemo(
    () =>
      isLivreur
        ? myDeliveries.filter(
            (d) => d.status !== 'livrée' && d.status !== 'non_livrée' && d.status !== 'annulée',
          )
        : [],
    [isLivreur, myDeliveries],
  )

  /** Validated/locked deliveries for the selected calendar day (default: today). */
  const livreurValidatedForDay = useMemo(() => {
    if (!isLivreur) return []
    return myDeliveries.filter(
      (d) =>
        (d.status === 'livrée' || d.status === 'non_livrée' || d.status === 'annulée') &&
        validationDayKey(d) === validatedDay,
    )
  }, [isLivreur, myDeliveries, validatedDay])

  const filtered = useMemo(() => {
    if (!isLivreur) {
      return filter === 'all' ? myDeliveries : myDeliveries.filter((d) => d.status === filter)
    }
    const pool = [...livreurPending, ...livreurValidatedForDay]
    return filter === 'all' ? pool : pool.filter((d) => d.status === filter)
  }, [isLivreur, myDeliveries, filter, livreurPending, livreurValidatedForDay])

  const isTodayValidated = validatedDay === todayKey()
  const isTodaySituation = situationDay === todayKey()

  const livreurSituation = useMemo(() => {
    if (!isLivreur) return null
    return computeLivreurSituationDuJour(
      myDeliveries.map((d) => ({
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
  }, [isLivreur, myDeliveries, salesById, situationDay])

  function draftStatusFor(d: Delivery): DeliveryStatus {
    return livreurDraftStatus[d.id] || d.status
  }

  async function validateLivreurDelivery(d: Delivery) {
    const nextStatus = draftStatusFor(d)
    if (nextStatus === d.status) {
      flash('Choisissez un nouveau statut avant de valider.')
      return
    }
    const sale = d.saleId ? salesById.get(d.saleId) : undefined
    const label = DELIVERY_STATUS_LABELS[nextStatus]
    const locksAfter = nextStatus === 'livrée' || nextStatus === 'annulée'
    const ok = confirm(
      `Confirmer « ${label} » pour ${d.trackingCode}` +
        (sale ? ` (vente ${sale.id})` : '') +
        ' ?' +
        (locksAfter
          ? `\n\nAprès « ${label} », vous ne pourrez plus modifier ce statut.`
          : ''),
    )
    if (!ok) return
    setValidatingId(d.id)
    try {
      const r = await updateDeliveryStatus(d.id, nextStatus)
      if (r.ok === false) {
        flash(r.error)
        return
      }
      setLivreurDraftStatus((prev) => {
        const copy = { ...prev }
        delete copy[d.id]
        return copy
      })
      flash(
        nextStatus === 'livrée' && r.sale?.status === 'payée'
          ? `Livré et payé — vente ${r.sale.id} passée en Payée.`
          : nextStatus === 'livrée'
            ? `Livré et payé — ${d.trackingCode} validé (verrouillé).`
            : nextStatus === 'annulée'
              ? `Annulé — ${d.trackingCode} validé (verrouillé).`
              : nextStatus === 'en_transit'
                ? `Reporté — ${d.trackingCode} (modifiable tant que non final).`
                : `Statut « ${label} » enregistré pour ${d.trackingCode}.`,
      )
    } finally {
      setValidatingId(null)
    }
  }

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
              ? 'Vos courses — choisissez le statut puis validez ; « Livré et payé » ou « Annulé » verrouille ensuite ; « Reporté » reste modifiable'
              : 'Suivi ECLAT PLUS · « Livré et payé » passe la vente de « en attente » à « Payée »'}
          </p>
        </div>
        {!isLivreur && (
          <button type="button" className="btn btn-primary" onClick={() => setShowForm(true)}>
            <Plus size={16} /> Nouvelle livraison
          </button>
        )}
      </header>

      {isLivreur && livreurSituation && (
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
            <span className="muted" style={{ fontSize: '0.85rem' }}>
              {isTodaySituation
                ? 'Aujourd’hui (par défaut)'
                : `Jour · ${situationDay}`}
            </span>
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
              <div className="stat-hint">
                sur confirmées (hors ventes) · jour {formatMoney(livreurSituation.fraisLivraison.total)}
              </div>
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
      )}

      {isLivreur && (
        <section className="panel" style={{ marginBottom: '1rem' }}>
          <div className="panel-header">
            <h2 className="panel-title">Valider une course</h2>
          </div>
          <p className="muted" style={{ marginTop: 0 }}>
            Sélectionnez un statut, puis validez. Une fois <strong>Livré et payé</strong> ou{' '}
            <strong>Annulé</strong>, le choix est verrouillé. <strong>Reporté</strong> reste
            modifiable.
          </p>
          {livreurPending.length === 0 ? (
            <p className="empty">Aucune course en attente de validation.</p>
          ) : (
            <div className="livreur-validate-list">
              {livreurPending.map((d) => {
                const sale = d.saleId ? salesById.get(d.saleId) : undefined
                const draft = draftStatusFor(d)
                return (
                  <div key={d.id} className="livreur-validate-row">
                    <div>
                      <div className="strong">{d.trackingCode}</div>
                      <div className="muted" style={{ fontSize: '0.85rem' }}>
                        {d.customerName}
                        {sale ? ` · ${sale.id}` : ''} · {formatMoney(d.total)}
                      </div>
                      <div className="muted" style={{ fontSize: '0.8rem', marginTop: 2 }}>
                        Statut actuel : {DELIVERY_STATUS_LABELS[d.status]}
                      </div>
                    </div>
                    <div className="livreur-validate-actions">
                      <label className="field" style={{ margin: 0, minWidth: '11rem' }}>
                        <span className="muted" style={{ fontSize: '0.75rem' }}>Statut</span>
                        <select
                          className="status-select"
                          value={draft}
                          disabled={validatingId === d.id}
                          onChange={(e) =>
                            setLivreurDraftStatus((prev) => ({
                              ...prev,
                              [d.id]: e.target.value as DeliveryStatus,
                            }))
                          }
                        >
                          {livreurStatuses.map((s) => (
                            <option key={s} value={s}>
                              {DELIVERY_STATUS_LABELS[s]}
                            </option>
                          ))}
                        </select>
                      </label>
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={validatingId === d.id || draft === d.status}
                        onClick={() => void validateLivreurDelivery(d)}
                      >
                        {validatingId === d.id ? 'Validation…' : 'Valider'}
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </section>
      )}

      <section className="panel">
        {isLivreur && (
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              gap: '0.5rem',
              marginBottom: '0.75rem',
            }}
          >
            <span className="muted" style={{ fontSize: '0.85rem' }}>
              Validées du jour
              {isTodayValidated ? ' (aujourd’hui)' : ` · ${validatedDay}`}
            </span>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setValidatedDay((d) => shiftDayKey(d, -1))}
              aria-label="Jour précédent"
            >
              ‹
            </button>
            <input
              type="date"
              value={validatedDay}
              onChange={(e) => {
                const next = e.target.value
                if (/^\d{4}-\d{2}-\d{2}$/.test(next)) setValidatedDay(next)
              }}
              style={{ maxWidth: '11rem' }}
              aria-label="Date des livraisons validées"
            />
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setValidatedDay((d) => shiftDayKey(d, 1))}
              aria-label="Jour suivant"
            >
              ›
            </button>
            {!isTodayValidated && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setValidatedDay(todayKey())}
              >
                Aujourd’hui
              </button>
            )}
            <span className="muted" style={{ fontSize: '0.8rem' }}>
              {livreurValidatedForDay.length} validée(s) · les courses ouvertes restent visibles
            </span>
          </div>
        )}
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
                  const awaiting =
                    sale?.status === 'en_attente' &&
                    d.status !== 'annulée' &&
                    d.status !== 'non_livrée'
                  const statusLockedForUser = d.status === 'annulée' && !isSuperAdmin
                  const livreurLocked =
                    isLivreur &&
                    (d.status === 'livrée' || d.status === 'non_livrée' || d.status === 'annulée')
                  return (
                    <tr
                      key={d.id}
                      className={
                        locked
                          ? 'row-cancelled'
                          : d.status === 'non_livrée'
                            ? 'row-cancelled'
                            : awaiting
                              ? 'row-pending'
                              : undefined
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
                      <td className="strong">
                        <div>{formatMoney(d.total, { suffix: false })}</div>
                        {canEditStatusInTable && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ marginTop: 4 }}
                            onClick={() => {
                              setCostTarget(d)
                              setCourierCost(d.courierCost || 0)
                              setExtraFees(d.extraFees || 0)
                              setCourierSettlement(
                                (d.courierSettlementStatus as CourierSettlementStatus) || 'non_réglé',
                              )
                            }}
                          >
                            Frais livreur
                            {typeof d.courierCost === 'number'
                              ? ` · marge ${formatMoney((d.deliveryFee || 0) - (d.courierCost || 0) - (d.extraFees || 0), { suffix: false })}`
                              : ''}
                          </button>
                        )}
                      </td>
                      <td>
                        {canEditStatusInTable && !statusLockedForUser ? (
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
                          <span
                            className={`badge ${
                              locked || d.status === 'annulée' || d.status === 'non_livrée'
                                ? 'badge-danger'
                                : d.status === 'livrée'
                                  ? 'badge-ok'
                                  : 'badge-info'
                            }`}
                          >
                            {DELIVERY_STATUS_LABELS[d.status]}
                            {statusLockedForUser || livreurLocked ? ' · verrouillé' : ''}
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
                            {awaiting && isLivreur && (
                              <div className="muted" style={{ fontSize: '0.75rem', marginTop: 4 }}>
                                Passe en Payée à la validation « Livré et payé »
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
      {costTarget && (
        <Modal title={`Frais livraison ${costTarget.trackingCode}`} onClose={() => setCostTarget(null)}>
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              try {
                const res = await api<{
                  deliveryFeeBilled: number
                  courierCost: number
                  extraFees: number
                  deliveryMargin: number
                }>(`/api/finance/deliveries/${costTarget.id}/costs`, {
                  method: 'PATCH',
                  json: {
                    courierCost,
                    extraFees,
                    courierSettlementStatus: courierSettlement,
                  },
                })
                flash(
                  `Marge livraison : ${formatMoney(res.deliveryMargin)} (facturé ${formatMoney(res.deliveryFeeBilled)})`,
                )
                setCostTarget(null)
                await refresh()
              } catch (err) {
                flash(err instanceof Error ? err.message : 'Erreur')
              }
            }}
          >
            <p className="muted">
              Facturé au client : {formatMoney(costTarget.deliveryFee || 0)} — ne pas double-compter dans
              les dépenses.
            </p>
            <div className="form-grid">
              <div className="field">
                <label>Coût réel livreur</label>
                <input
                  type="number"
                  min={0}
                  value={courierCost}
                  onChange={(e) => setCourierCost(Number(e.target.value) || 0)}
                />
              </div>
              <div className="field">
                <label>Frais supplémentaires</label>
                <input
                  type="number"
                  min={0}
                  value={extraFees}
                  onChange={(e) => setExtraFees(Number(e.target.value) || 0)}
                />
              </div>
              <div className="field full">
                <label>Règlement livreur</label>
                <select
                  value={courierSettlement}
                  onChange={(e) => setCourierSettlement(e.target.value as CourierSettlementStatus)}
                >
                  {(Object.keys(COURIER_SETTLEMENT_LABELS) as CourierSettlementStatus[]).map((k) => (
                    <option key={k} value={k}>
                      {COURIER_SETTLEMENT_LABELS[k]}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="modal-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setCostTarget(null)}>
                Fermer
              </button>
              <button type="submit" className="btn btn-primary">
                Enregistrer
              </button>
            </div>
          </form>
        </Modal>
      )}
      <Toast message={toast} />
    </>
  )
}
