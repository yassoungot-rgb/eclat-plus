import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Download, Plus } from 'lucide-react'
import { api } from '../lib/api'
import { formatMoney, formatDate } from '../lib/format'
import {
  SUPPLIER_PAYMENT_METHODS,
  downloadCsv,
  type Expense,
  type ExpenseCategory,
  type SupplierPaymentMethod,
  type TreasuryAccount,
} from '../lib/finance'
import { Modal } from '../components/Modal'
import { Toast } from '../components/Toast'

export function Expenses() {
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [categories, setCategories] = useState<ExpenseCategory[]>([])
  const [accounts, setAccounts] = useState<TreasuryAccount[]>([])
  const [toast, setToast] = useState<string | null>(null)
  const [show, setShow] = useState(false)
  const [catName, setCatName] = useState('')
  const [filterCat, setFilterCat] = useState('all')
  const [query, setQuery] = useState('')
  const [cancelId, setCancelId] = useState<string | null>(null)
  const [cancelReason, setCancelReason] = useState('')
  const [form, setForm] = useState({
    expenseDate: new Date().toISOString().slice(0, 10),
    categoryId: '',
    label: '',
    beneficiary: '',
    amount: 0,
    method: 'espèces' as SupplierPaymentMethod,
    accountId: '',
    note: '',
  })

  function flash(msg: string) {
    setToast(msg)
    window.setTimeout(() => setToast(null), 2500)
  }

  async function load() {
    const [e, c, a] = await Promise.all([
      api<{ expenses: Expense[] }>('/api/expenses'),
      api<{ categories: ExpenseCategory[] }>('/api/expenses/categories'),
      api<{ accounts: TreasuryAccount[] }>('/api/treasury/accounts'),
    ])
    setExpenses(e.expenses)
    setCategories(c.categories.filter((x) => x.active))
    setAccounts(a.accounts.filter((x) => x.active))
    if (!form.categoryId && c.categories[0]) {
      setForm((f) => ({ ...f, categoryId: c.categories[0]!.id }))
    }
    if (!form.accountId && a.accounts[0]) {
      setForm((f) => ({ ...f, accountId: a.accounts[0]!.id }))
    }
  }

  useEffect(() => {
    void load().catch((err) => flash(err instanceof Error ? err.message : 'Erreur'))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const filtered = useMemo(() => {
    return expenses.filter((e) => {
      if (filterCat !== 'all' && e.categoryId !== filterCat) return false
      const q = query.trim().toLowerCase()
      if (!q) return true
      return `${e.id} ${e.label} ${e.beneficiary} ${e.categoryName}`.toLowerCase().includes(q)
    })
  }, [expenses, filterCat, query])

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    try {
      await api('/api/expenses', { method: 'POST', json: form })
      flash('Dépense enregistrée.')
      setShow(false)
      await load()
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Erreur')
    }
  }

  async function addCategory(e: FormEvent) {
    e.preventDefault()
    try {
      await api('/api/expenses/categories', {
        method: 'POST',
        json: { name: catName, kind: 'variable' },
      })
      setCatName('')
      flash('Catégorie ajoutée.')
      await load()
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Erreur')
    }
  }

  async function cancelExpense(e: FormEvent) {
    e.preventDefault()
    if (!cancelId) return
    try {
      await api(`/api/expenses/${cancelId}/cancel`, {
        method: 'POST',
        json: { reason: cancelReason },
      })
      flash('Dépense annulée.')
      setCancelId(null)
      setCancelReason('')
      await load()
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Erreur')
    }
  }

  function exportCsv() {
    downloadCsv('eclat-plus-depenses.csv', [
      ['N°', 'Date', 'Catégorie', 'Désignation', 'Bénéficiaire', 'Montant', 'Mode', 'Statut'],
      ...filtered.map((e) => [
        e.id,
        e.expenseDate,
        e.categoryName,
        e.label,
        e.beneficiary,
        e.amount,
        e.method,
        e.status,
      ]),
    ])
  }

  return (
    <>
      <header className="topbar">
        <div>
          <h1 className="page-title">Dépenses</h1>
          <p className="page-subtitle">Charges fixes et variables — sync trésorerie</p>
        </div>
        <div className="row-actions">
          <button type="button" className="btn btn-secondary" onClick={exportCsv}>
            <Download size={16} /> Export CSV
          </button>
          <button type="button" className="btn btn-primary" onClick={() => setShow(true)}>
            <Plus size={16} /> Nouvelle dépense
          </button>
        </div>
      </header>

      <section className="panel" style={{ marginBottom: '1rem' }}>
        <form onSubmit={addCategory} className="form-grid">
          <div className="field">
            <label>Nouvelle catégorie</label>
            <input value={catName} onChange={(e) => setCatName(e.target.value)} placeholder="Ex. Publicité live" />
          </div>
          <div className="field" style={{ display: 'flex', alignItems: 'end' }}>
            <button type="submit" className="btn btn-secondary">
              Ajouter
            </button>
          </div>
        </form>
      </section>

      <section className="panel">
        <div className="panel-header">
          <h2 className="panel-title">Historique ({filtered.length})</h2>
          <div className="row-actions">
            <select value={filterCat} onChange={(e) => setFilterCat(e.target.value)}>
              <option value="all">Toutes catégories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <input className="search" placeholder="Rechercher…" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
        </div>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>N°</th>
                <th>Date</th>
                <th>Catégorie</th>
                <th>Désignation</th>
                <th>Montant</th>
                <th>Compte</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((e) => (
                <tr key={e.id} className={e.status === 'annulé' ? 'row-cancelled' : undefined}>
                  <td className="strong">{e.id}</td>
                  <td>{formatDate(e.expenseDate)}</td>
                  <td>{e.categoryName}</td>
                  <td>
                    <div>{e.label}</div>
                    <div className="muted" style={{ fontSize: '0.8rem' }}>
                      {e.beneficiary || e.createdByName || '—'}
                    </div>
                  </td>
                  <td className="strong">{formatMoney(e.amount, { suffix: false })}</td>
                  <td>{e.accountName || '—'}</td>
                  <td>
                    {e.status === 'validé' && (
                      <button type="button" className="btn btn-danger btn-sm" onClick={() => setCancelId(e.id)}>
                        Annuler
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {show && (
        <Modal title="Nouvelle dépense" onClose={() => setShow(false)} wide>
          <form onSubmit={onSubmit}>
            <div className="form-grid">
              <div className="field">
                <label>Date</label>
                <input
                  type="date"
                  required
                  value={form.expenseDate}
                  onChange={(e) => setForm({ ...form, expenseDate: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Catégorie</label>
                <select
                  required
                  value={form.categoryId}
                  onChange={(e) => setForm({ ...form, categoryId: e.target.value })}
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.kind === 'fixe' ? 'Fixe' : 'Variable'} — {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field full">
                <label>Désignation</label>
                <input required value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} />
              </div>
              <div className="field">
                <label>Bénéficiaire</label>
                <input value={form.beneficiary} onChange={(e) => setForm({ ...form, beneficiary: e.target.value })} />
              </div>
              <div className="field">
                <label>Montant</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={form.amount}
                  onChange={(e) => setForm({ ...form, amount: Number(e.target.value) || 0 })}
                />
              </div>
              <div className="field">
                <label>Mode</label>
                <select
                  value={form.method}
                  onChange={(e) => setForm({ ...form, method: e.target.value as SupplierPaymentMethod })}
                >
                  {(Object.keys(SUPPLIER_PAYMENT_METHODS) as SupplierPaymentMethod[]).map((k) => (
                    <option key={k} value={k}>
                      {SUPPLIER_PAYMENT_METHODS[k]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Compte débité</label>
                <select
                  required
                  value={form.accountId}
                  onChange={(e) => setForm({ ...form, accountId: e.target.value })}
                >
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({formatMoney(a.balance)})
                    </option>
                  ))}
                </select>
              </div>
              <div className="field full">
                <label>Observation</label>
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

      {cancelId && (
        <Modal title="Annuler la dépense" onClose={() => setCancelId(null)}>
          <form onSubmit={cancelExpense}>
            <div className="field">
              <label>Justification</label>
              <input required value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} />
            </div>
            <div className="modal-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setCancelId(null)}>
                Fermer
              </button>
              <button type="submit" className="btn btn-danger">
                Confirmer
              </button>
            </div>
          </form>
        </Modal>
      )}
      <Toast message={toast} />
    </>
  )
}
