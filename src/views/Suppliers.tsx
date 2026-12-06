import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Plus } from 'lucide-react'
import { api } from '../lib/api'
import { formatMoney, formatDate } from '../lib/format'
import type { Purchase, Supplier, SupplierPayment } from '../lib/finance'
import { Modal } from '../components/Modal'
import { Toast } from '../components/Toast'

const empty = {
  name: '',
  contactName: '',
  phone: '',
  whatsapp: '',
  email: '',
  address: '',
  city: '',
  country: "Côte d'Ivoire",
  note: '',
  active: true,
}

export function Suppliers() {
  const [suppliers, setSuppliers] = useState<Supplier[]>([])
  const [query, setQuery] = useState('')
  const [show, setShow] = useState(false)
  const [editId, setEditId] = useState<string | null>(null)
  const [form, setForm] = useState(empty)
  const [toast, setToast] = useState<string | null>(null)
  const [detail, setDetail] = useState<{
    supplier: Supplier
    purchases: Purchase[]
    payments: SupplierPayment[]
  } | null>(null)

  function flash(msg: string) {
    setToast(msg)
    window.setTimeout(() => setToast(null), 2500)
  }

  async function load() {
    const res = await api<{ suppliers: Supplier[] }>('/api/suppliers')
    setSuppliers(res.suppliers)
  }

  useEffect(() => {
    void load().catch((e) => flash(e instanceof Error ? e.message : 'Erreur'))
  }, [])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return suppliers
    return suppliers.filter((s) =>
      `${s.code} ${s.name} ${s.contactName} ${s.phone}`.toLowerCase().includes(q),
    )
  }, [suppliers, query])

  function openCreate() {
    setEditId(null)
    setForm(empty)
    setShow(true)
  }

  function openEdit(s: Supplier) {
    setEditId(s.id)
    setForm({
      name: s.name,
      contactName: s.contactName,
      phone: s.phone,
      whatsapp: s.whatsapp,
      email: s.email,
      address: s.address,
      city: s.city,
      country: s.country,
      note: s.note || '',
      active: s.active,
    })
    setShow(true)
  }

  async function openDetail(s: Supplier) {
    try {
      const res = await api<{
        supplier: Supplier
        purchases: Purchase[]
        payments: SupplierPayment[]
      }>(`/api/suppliers/${s.id}`)
      setDetail(res)
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Erreur')
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    try {
      if (editId) {
        await api(`/api/suppliers/${editId}`, { method: 'PATCH', json: form })
        flash('Fournisseur mis à jour.')
      } else {
        await api('/api/suppliers', { method: 'POST', json: form })
        flash('Fournisseur créé.')
      }
      setShow(false)
      await load()
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Erreur')
    }
  }

  return (
    <>
      <header className="topbar">
        <div>
          <h1 className="page-title">Fournisseurs</h1>
          <p className="page-subtitle">Fiches, dettes, historique d’achats et règlements</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={openCreate}>
          <Plus size={16} /> Nouveau fournisseur
        </button>
      </header>

      <section className="panel">
        <div className="panel-header">
          <h2 className="panel-title">Liste ({suppliers.length})</h2>
          <input className="search" placeholder="Rechercher…" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Code</th>
                <th>Nom</th>
                <th>Contact</th>
                <th>Achats</th>
                <th>Solde dû</th>
                <th>Statut</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((s) => (
                <tr key={s.id}>
                  <td className="strong">{s.code}</td>
                  <td>{s.name}</td>
                  <td>
                    <div>{s.contactName || '—'}</div>
                    <div className="muted" style={{ fontSize: '0.8rem' }}>
                      {s.phone || s.whatsapp || '—'}
                    </div>
                  </td>
                  <td>
                    {s.stats?.purchaseCount || 0} · {formatMoney(s.stats?.purchaseTotal || 0, { suffix: false })}
                  </td>
                  <td className="strong">{formatMoney(s.stats?.balanceDue || 0, { suffix: false })}</td>
                  <td>
                    <span className={`badge ${s.active ? 'badge-ok' : 'badge-warn'}`}>
                      {s.active ? 'Actif' : 'Inactif'}
                    </span>
                  </td>
                  <td>
                    <div className="row-actions">
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => void openDetail(s)}>
                        Fiche
                      </button>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => openEdit(s)}>
                        Modifier
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {show && (
        <Modal title={editId ? 'Modifier fournisseur' : 'Nouveau fournisseur'} onClose={() => setShow(false)} wide>
          <form onSubmit={onSubmit}>
            <div className="form-grid">
              <div className="field">
                <label>Raison sociale</label>
                <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>
              <div className="field">
                <label>Contact</label>
                <input value={form.contactName} onChange={(e) => setForm({ ...form, contactName: e.target.value })} />
              </div>
              <div className="field">
                <label>Téléphone</label>
                <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              </div>
              <div className="field">
                <label>WhatsApp</label>
                <input value={form.whatsapp} onChange={(e) => setForm({ ...form, whatsapp: e.target.value })} />
              </div>
              <div className="field">
                <label>E-mail</label>
                <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              </div>
              <div className="field">
                <label>Ville</label>
                <input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
              </div>
              <div className="field full">
                <label>Adresse</label>
                <input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
              </div>
              <div className="field">
                <label>Pays</label>
                <input value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value })} />
              </div>
              <div className="field">
                <label>Statut</label>
                <select
                  value={form.active ? '1' : '0'}
                  onChange={(e) => setForm({ ...form, active: e.target.value === '1' })}
                >
                  <option value="1">Actif</option>
                  <option value="0">Inactif</option>
                </select>
              </div>
              <div className="field full">
                <label>Informations complémentaires</label>
                <input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
              </div>
            </div>
            <div className="modal-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setShow(false)}>
                Annuler
              </button>
              <button type="submit" className="btn btn-primary">
                Enregistrer
              </button>
            </div>
          </form>
        </Modal>
      )}

      {detail && (
        <Modal title={`${detail.supplier.code} — ${detail.supplier.name}`} onClose={() => setDetail(null)} wide>
          <div className="stats-row">
            {[
              ['Achats', detail.supplier.stats?.purchaseCount || 0],
              ['Total achats', formatMoney(detail.supplier.stats?.purchaseTotal || 0)],
              ['Payé', formatMoney(detail.supplier.stats?.paidTotal || 0)],
              ['Solde dû', formatMoney(detail.supplier.stats?.balanceDue || 0)],
            ].map(([k, v]) => (
              <article key={String(k)} className="stat">
                <div className="stat-label">{k}</div>
                <div className="stat-value">{v}</div>
              </article>
            ))}
          </div>
          <p className="muted">
            Dernier achat :{' '}
            {detail.supplier.stats?.lastPurchaseAt
              ? formatDate(detail.supplier.stats.lastPurchaseAt)
              : '—'}
          </p>
          <h3 className="panel-title">Achats</h3>
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>N°</th>
                  <th>Date</th>
                  <th>Total</th>
                  <th>Payé</th>
                  <th>Solde</th>
                  <th>Statut</th>
                </tr>
              </thead>
              <tbody>
                {detail.purchases.map((p) => (
                  <tr key={p.id} className={p.status === 'annulé' ? 'row-cancelled' : undefined}>
                    <td>{p.id}</td>
                    <td>{formatDate(p.purchaseDate)}</td>
                    <td>{formatMoney(p.total, { suffix: false })}</td>
                    <td>{formatMoney(p.amountPaid, { suffix: false })}</td>
                    <td>{formatMoney(p.balanceDue, { suffix: false })}</td>
                    <td>{p.paymentStatus}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h3 className="panel-title" style={{ marginTop: '1rem' }}>
            Règlements
          </h3>
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Montant</th>
                  <th>Mode</th>
                  <th>Achat</th>
                  <th>Statut</th>
                </tr>
              </thead>
              <tbody>
                {detail.payments.map((p) => (
                  <tr key={p.id} className={p.status === 'annulé' ? 'row-cancelled' : undefined}>
                    <td>{formatDate(p.paymentDate)}</td>
                    <td>{formatMoney(p.amount, { suffix: false })}</td>
                    <td>{p.method}</td>
                    <td>{p.purchaseId || '—'}</td>
                    <td>{p.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Modal>
      )}
      <Toast message={toast} />
    </>
  )
}
