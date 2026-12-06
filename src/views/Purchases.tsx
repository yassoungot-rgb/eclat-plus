import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Plus } from 'lucide-react'
import { api } from '../lib/api'
import { useBoutique } from '../lib/store'
import { formatMoney, formatDate } from '../lib/format'
import {
  PURCHASE_PAYMENT_STATUS_LABELS,
  PURCHASE_TERMS_LABELS,
  SUPPLIER_PAYMENT_METHODS,
  type Purchase,
  type Supplier,
  type SupplierPaymentMethod,
  type TreasuryAccount,
} from '../lib/finance'
import { Modal } from '../components/Modal'
import { Toast } from '../components/Toast'

export function Purchases() {
  const { data } = useBoutique()
  const [purchases, setPurchases] = useState<Purchase[]>([])
  const [suppliers, setSuppliers] = useState<Supplier[]>([])
  const [accounts, setAccounts] = useState<TreasuryAccount[]>([])
  const [toast, setToast] = useState<string | null>(null)
  const [show, setShow] = useState(false)
  const [payTarget, setPayTarget] = useState<Purchase | null>(null)
  const [cancelTarget, setCancelTarget] = useState<Purchase | null>(null)
  const [cancelReason, setCancelReason] = useState('')
  const [supplierId, setSupplierId] = useState('')
  const [purchaseDate, setPurchaseDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [invoiceRef, setInvoiceRef] = useState('')
  const [discount, setDiscount] = useState(0)
  const [shippingFee, setShippingFee] = useState(0)
  const [otherFees, setOtherFees] = useState(0)
  const [paymentTerms, setPaymentTerms] = useState<'comptant' | 'partiel' | 'crédit'>('crédit')
  const [amountPaid, setAmountPaid] = useState(0)
  const [paymentMethod, setPaymentMethod] = useState<SupplierPaymentMethod>('espèces')
  const [accountId, setAccountId] = useState('')
  const [dueDate, setDueDate] = useState('')
  const [note, setNote] = useState('')
  const [lines, setLines] = useState([{ productId: '', quantity: 1, unitCost: 0 }])
  const [payAmount, setPayAmount] = useState(0)
  const [payMethod, setPayMethod] = useState<SupplierPaymentMethod>('espèces')
  const [payAccountId, setPayAccountId] = useState('')
  const [payDate, setPayDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [payRef, setPayRef] = useState('')

  function flash(msg: string) {
    setToast(msg)
    window.setTimeout(() => setToast(null), 2800)
  }

  async function load() {
    const [p, s, a] = await Promise.all([
      api<{ purchases: Purchase[] }>('/api/purchases'),
      api<{ suppliers: Supplier[] }>('/api/suppliers'),
      api<{ accounts: TreasuryAccount[] }>('/api/treasury/accounts'),
    ])
    setPurchases(p.purchases)
    setSuppliers(s.suppliers.filter((x) => x.active))
    setAccounts(a.accounts.filter((x) => x.active))
    if (!accountId && a.accounts[0]) setAccountId(a.accounts[0].id)
    if (!payAccountId && a.accounts[0]) setPayAccountId(a.accounts[0].id)
  }

  useEffect(() => {
    void load().catch((e) => flash(e instanceof Error ? e.message : 'Erreur'))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const preview = useMemo(() => {
    const subtotal = lines.reduce((sum, l) => sum + (l.quantity || 0) * (l.unitCost || 0), 0)
    const total = Math.max(0, subtotal - (discount || 0)) + (shippingFee || 0) + (otherFees || 0)
    return { subtotal, total }
  }, [lines, discount, shippingFee, otherFees])

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    try {
      await api('/api/purchases', {
        method: 'POST',
        json: {
          supplierId,
          purchaseDate,
          invoiceRef,
          discount,
          shippingFee,
          otherFees,
          paymentTerms,
          amountPaid: paymentTerms === 'comptant' ? preview.total : amountPaid,
          paymentMethod,
          accountId,
          dueDate: dueDate || undefined,
          note,
          items: lines
            .filter((l) => l.productId)
            .map((l) => ({ productId: l.productId, quantity: l.quantity, unitCost: l.unitCost })),
        },
      })
      flash('Achat enregistré — stock mis à jour.')
      setShow(false)
      setLines([{ productId: '', quantity: 1, unitCost: 0 }])
      await load()
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Erreur')
    }
  }

  async function submitPayment(e: FormEvent) {
    e.preventDefault()
    if (!payTarget) return
    try {
      await api('/api/finance/supplier-payments', {
        method: 'POST',
        json: {
          purchaseId: payTarget.id,
          amount: payAmount,
          method: payMethod,
          accountId: payAccountId,
          paymentDate: payDate,
          reference: payRef,
        },
      })
      flash('Paiement enregistré.')
      setPayTarget(null)
      await load()
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Erreur')
    }
  }

  async function submitCancel(e: FormEvent) {
    e.preventDefault()
    if (!cancelTarget) return
    try {
      await api(`/api/purchases/${cancelTarget.id}/cancel`, {
        method: 'POST',
        json: { reason: cancelReason },
      })
      flash('Achat annulé — mouvements de stock inversés.')
      setCancelTarget(null)
      setCancelReason('')
      await load()
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Erreur')
    }
  }

  return (
    <>
      <header className="topbar">
        <div>
          <h1 className="page-title">Achats</h1>
          <p className="page-subtitle">Approvisionnements, stock (CMP) et paiements fournisseurs</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setShow(true)}>
          <Plus size={16} /> Nouvel achat
        </button>
      </header>

      <section className="panel">
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>N°</th>
                <th>Date</th>
                <th>Fournisseur</th>
                <th>Total</th>
                <th>Payé</th>
                <th>Solde</th>
                <th>Paiement</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {purchases.map((p) => (
                <tr key={p.id} className={p.status === 'annulé' ? 'row-cancelled' : undefined}>
                  <td className="strong">{p.id}</td>
                  <td>{formatDate(p.purchaseDate)}</td>
                  <td>{p.supplierName}</td>
                  <td>{formatMoney(p.total, { suffix: false })}</td>
                  <td>{formatMoney(p.amountPaid, { suffix: false })}</td>
                  <td>{formatMoney(p.balanceDue, { suffix: false })}</td>
                  <td>
                    <span className="badge badge-info">
                      {PURCHASE_PAYMENT_STATUS_LABELS[p.paymentStatus] || p.paymentStatus}
                    </span>
                  </td>
                  <td>
                    <div className="row-actions">
                      {p.status === 'validé' && p.balanceDue > 0 && (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => {
                            setPayTarget(p)
                            setPayAmount(p.balanceDue)
                          }}
                        >
                          Payer
                        </button>
                      )}
                      {p.status === 'validé' && (
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={() => setCancelTarget(p)}
                        >
                          Annuler
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {show && (
        <Modal title="Nouvel achat" onClose={() => setShow(false)} wide>
          <form onSubmit={onSubmit}>
            <div className="form-grid">
              <div className="field">
                <label>Fournisseur</label>
                <select required value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
                  <option value="">Choisir…</option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code} — {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Date</label>
                <input type="date" required value={purchaseDate} onChange={(e) => setPurchaseDate(e.target.value)} />
              </div>
              <div className="field">
                <label>Réf. facture</label>
                <input value={invoiceRef} onChange={(e) => setInvoiceRef(e.target.value)} />
              </div>
              <div className="field">
                <label>Modalité</label>
                <select
                  value={paymentTerms}
                  onChange={(e) => setPaymentTerms(e.target.value as typeof paymentTerms)}
                >
                  {(Object.keys(PURCHASE_TERMS_LABELS) as (keyof typeof PURCHASE_TERMS_LABELS)[]).map(
                    (k) => (
                      <option key={k} value={k}>
                        {PURCHASE_TERMS_LABELS[k]}
                      </option>
                    ),
                  )}
                </select>
              </div>
            </div>

            <div className="line-builder" style={{ margin: '1rem 0' }}>
              {lines.map((line, idx) => (
                <div className="line-row" key={idx}>
                  <select
                    required
                    value={line.productId}
                    onChange={(e) => {
                      const product = data.products.find((p) => p.id === e.target.value)
                      const next = [...lines]
                      next[idx] = {
                        ...line,
                        productId: e.target.value,
                        unitCost: product ? Math.round(product.cost) : line.unitCost,
                      }
                      setLines(next)
                    }}
                  >
                    <option value="">Produit…</option>
                    {data.products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    value={line.quantity}
                    onChange={(e) => {
                      const next = [...lines]
                      next[idx] = { ...line, quantity: Number(e.target.value) || 0 }
                      setLines(next)
                    }}
                  />
                  <input
                    type="number"
                    min={0}
                    value={line.unitCost}
                    onChange={(e) => {
                      const next = [...lines]
                      next[idx] = { ...line, unitCost: Number(e.target.value) || 0 }
                      setLines(next)
                    }}
                    placeholder="Coût"
                  />
                </div>
              ))}
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setLines([...lines, { productId: '', quantity: 1, unitCost: 0 }])}
              >
                <Plus size={14} /> Ligne
              </button>
            </div>

            <div className="form-grid">
              <div className="field">
                <label>Remise</label>
                <input type="number" min={0} value={discount} onChange={(e) => setDiscount(Number(e.target.value) || 0)} />
              </div>
              <div className="field">
                <label>Transport</label>
                <input
                  type="number"
                  min={0}
                  value={shippingFee}
                  onChange={(e) => setShippingFee(Number(e.target.value) || 0)}
                />
              </div>
              <div className="field">
                <label>Autres frais</label>
                <input
                  type="number"
                  min={0}
                  value={otherFees}
                  onChange={(e) => setOtherFees(Number(e.target.value) || 0)}
                />
              </div>
              <div className="field">
                <label>Total</label>
                <input readOnly value={formatMoney(preview.total)} />
              </div>
              {paymentTerms !== 'crédit' && (
                <>
                  <div className="field">
                    <label>Montant payé</label>
                    <input
                      type="number"
                      min={0}
                      value={paymentTerms === 'comptant' ? preview.total : amountPaid}
                      disabled={paymentTerms === 'comptant'}
                      onChange={(e) => setAmountPaid(Number(e.target.value) || 0)}
                    />
                  </div>
                  <div className="field">
                    <label>Mode</label>
                    <select
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value as SupplierPaymentMethod)}
                    >
                      {(Object.keys(SUPPLIER_PAYMENT_METHODS) as SupplierPaymentMethod[]).map((k) => (
                        <option key={k} value={k}>
                          {SUPPLIER_PAYMENT_METHODS[k]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label>Compte</label>
                    <select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
                      {accounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </>
              )}
              {paymentTerms === 'crédit' && (
                <div className="field">
                  <label>Échéance</label>
                  <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
                </div>
              )}
              <div className="field full">
                <label>Note</label>
                <input value={note} onChange={(e) => setNote(e.target.value)} />
              </div>
            </div>
            <div className="modal-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setShow(false)}>
                Annuler
              </button>
              <button type="submit" className="btn btn-primary">
                Valider l’achat
              </button>
            </div>
          </form>
        </Modal>
      )}

      {payTarget && (
        <Modal title={`Paiement ${payTarget.id}`} onClose={() => setPayTarget(null)}>
          <form onSubmit={submitPayment}>
            <p className="muted">Solde dû : {formatMoney(payTarget.balanceDue)}</p>
            <div className="form-grid">
              <div className="field">
                <label>Montant</label>
                <input
                  type="number"
                  min={1}
                  max={payTarget.balanceDue}
                  required
                  value={payAmount}
                  onChange={(e) => setPayAmount(Number(e.target.value) || 0)}
                />
              </div>
              <div className="field">
                <label>Date</label>
                <input type="date" required value={payDate} onChange={(e) => setPayDate(e.target.value)} />
              </div>
              <div className="field">
                <label>Mode</label>
                <select value={payMethod} onChange={(e) => setPayMethod(e.target.value as SupplierPaymentMethod)}>
                  {(Object.keys(SUPPLIER_PAYMENT_METHODS) as SupplierPaymentMethod[]).map((k) => (
                    <option key={k} value={k}>
                      {SUPPLIER_PAYMENT_METHODS[k]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Compte</label>
                <select value={payAccountId} onChange={(e) => setPayAccountId(e.target.value)}>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({formatMoney(a.balance)})
                    </option>
                  ))}
                </select>
              </div>
              <div className="field full">
                <label>Référence</label>
                <input value={payRef} onChange={(e) => setPayRef(e.target.value)} />
              </div>
            </div>
            <div className="modal-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setPayTarget(null)}>
                Fermer
              </button>
              <button type="submit" className="btn btn-primary">
                Enregistrer le paiement
              </button>
            </div>
          </form>
        </Modal>
      )}

      {cancelTarget && (
        <Modal title={`Annuler ${cancelTarget.id}`} onClose={() => setCancelTarget(null)}>
          <form onSubmit={submitCancel}>
            <p className="muted">Justification obligatoire. Les quantités seront retirées du stock.</p>
            <div className="field">
              <label>Motif</label>
              <input required value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} />
            </div>
            <div className="modal-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setCancelTarget(null)}>
                Fermer
              </button>
              <button type="submit" className="btn btn-danger">
                Confirmer l’annulation
              </button>
            </div>
          </form>
        </Modal>
      )}
      <Toast message={toast} />
    </>
  )
}
