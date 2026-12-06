import { useMemo, useState, type FormEvent } from 'react'
import { Plus } from 'lucide-react'
import { useBoutique } from '../lib/store'
import { formatMoney, formatDateTime } from '../lib/format'
import { CATEGORY_LABELS, type Product, type ProductCategory } from '../types'
import { Modal } from '../components/Modal'
import { Toast } from '../components/Toast'

const empty = {
  name: '',
  brand: '',
  category: 'soins' as ProductCategory,
  sku: '',
  price: 0,
  cost: 0,
  quantity: 0,
  lowStockThreshold: 5,
  unit: 'unité',
}

export function Stock() {
  const { data, addProduct, updateProduct, deleteProduct, adjustStock, lowStockProducts } = useBoutique()
  const [query, setQuery] = useState('')
  const [show, setShow] = useState(false)
  const [editId, setEditId] = useState<string | null>(null)
  const [form, setForm] = useState(empty)
  const [toast, setToast] = useState<string | null>(null)
  const [adjustId, setAdjustId] = useState<string | null>(null)
  const [delta, setDelta] = useState(0)
  const [note, setNote] = useState('')

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return data.products
    return data.products.filter((p) =>
      `${p.name} ${p.brand} ${p.sku}`.toLowerCase().includes(q),
    )
  }, [data.products, query])

  function flash(msg: string) {
    setToast(msg)
    window.setTimeout(() => setToast(null), 2500)
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (editId) {
      await updateProduct(editId, form)
      flash('Produit mis à jour.')
    } else {
      await addProduct(form)
      flash('Produit ajouté.')
    }
    setShow(false)
  }

  function openEdit(p: Product) {
    setEditId(p.id)
    setForm({
      name: p.name,
      brand: p.brand,
      category: p.category,
      sku: p.sku,
      price: p.price,
      cost: p.cost,
      quantity: p.quantity,
      lowStockThreshold: p.lowStockThreshold,
      unit: p.unit,
    })
    setShow(true)
  }

  return (
    <>
      <header className="topbar">
        <div>
          <h1 className="page-title">Stock</h1>
          <p className="page-subtitle">{lowStockProducts.length} alerte(s) bas</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => { setEditId(null); setForm(empty); setShow(true) }}>
          <Plus size={16} /> Produit
        </button>
      </header>
      <section className="panel">
        <input className="search" placeholder="Rechercher…" value={query} onChange={(e) => setQuery(e.target.value)} style={{ marginBottom: '1rem' }} />
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr><th>Produit</th><th>SKU</th><th>Prix</th><th>Qté</th><th></th></tr>
            </thead>
            <tbody>
              {filtered.map((p) => (
                <tr key={p.id}>
                  <td>
                    <div className="strong">{p.name}</div>
                    <div className="muted">{p.brand} · {CATEGORY_LABELS[p.category]}</div>
                  </td>
                  <td>{p.sku}</td>
                  <td>{formatMoney(p.price, { suffix: false })}</td>
                  <td>
                    <span className={`badge ${p.quantity <= p.lowStockThreshold ? 'badge-warn' : 'badge-ok'}`}>
                      {p.quantity} {p.unit}
                    </span>
                  </td>
                  <td>
                    <div className="row-actions">
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => openEdit(p)}>Modifier</button>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setAdjustId(p.id); setDelta(0); setNote('') }}>Ajuster</button>
                      <button type="button" className="btn btn-danger btn-sm" onClick={async () => { if (confirm('Supprimer ?')) { await deleteProduct(p.id); flash('Supprimé.') } }}>Suppr.</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel" style={{ marginTop: '1rem' }}>
        <h2 className="panel-title">Mouvements récents</h2>
        <div className="table-wrap">
          <table className="data">
            <thead><tr><th>Date</th><th>Type</th><th>Qté</th><th>Note</th></tr></thead>
            <tbody>
              {data.movements.slice(0, 20).map((m) => (
                <tr key={m.id}>
                  <td>{formatDateTime(m.createdAt)}</td>
                  <td>{m.type}</td>
                  <td>{m.quantity}</td>
                  <td>{m.note || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {show && (
        <Modal title={editId ? 'Modifier produit' : 'Nouveau produit'} onClose={() => setShow(false)}>
          <form onSubmit={onSubmit}>
            <div className="form-grid">
              <div className="field"><label>Nom</label><input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
              <div className="field"><label>Marque</label><input required value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} /></div>
              <div className="field">
                <label>Catégorie</label>
                <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as ProductCategory })}>
                  {(Object.keys(CATEGORY_LABELS) as ProductCategory[]).map((k) => <option key={k} value={k}>{CATEGORY_LABELS[k]}</option>)}
                </select>
              </div>
              <div className="field"><label>SKU</label><input required value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} /></div>
              <div className="field"><label>Prix</label><input type="number" required value={form.price} onChange={(e) => setForm({ ...form, price: Number(e.target.value) })} /></div>
              <div className="field"><label>Coût</label><input type="number" required value={form.cost} onChange={(e) => setForm({ ...form, cost: Number(e.target.value) })} /></div>
              {!editId && <div className="field"><label>Quantité</label><input type="number" required value={form.quantity} onChange={(e) => setForm({ ...form, quantity: Number(e.target.value) })} /></div>}
              <div className="field"><label>Seuil bas</label><input type="number" required value={form.lowStockThreshold} onChange={(e) => setForm({ ...form, lowStockThreshold: Number(e.target.value) })} /></div>
              <div className="field"><label>Unité</label><input required value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} /></div>
            </div>
            <div className="modal-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setShow(false)}>Annuler</button>
              <button type="submit" className="btn btn-primary">Enregistrer</button>
            </div>
          </form>
        </Modal>
      )}

      {adjustId && (
        <Modal title="Ajuster le stock" onClose={() => setAdjustId(null)}>
          <form onSubmit={async (e) => { e.preventDefault(); await adjustStock(adjustId, delta, note); setAdjustId(null); flash('Stock ajusté.') }}>
            <div className="field"><label>Delta (+/-)</label><input type="number" required value={delta} onChange={(e) => setDelta(Number(e.target.value))} /></div>
            <div className="field"><label>Note</label><input value={note} onChange={(e) => setNote(e.target.value)} /></div>
            <div className="modal-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setAdjustId(null)}>Annuler</button>
              <button type="submit" className="btn btn-primary">Valider</button>
            </div>
          </form>
        </Modal>
      )}
      <Toast message={toast} />
    </>
  )
}
