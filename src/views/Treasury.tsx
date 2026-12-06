import { useEffect, useState, type FormEvent } from 'react'
import { ArrowLeftRight, Plus } from 'lucide-react'
import { api } from '../lib/api'
import { formatMoney, formatDate } from '../lib/format'
import type { TreasuryAccount, TreasuryTransaction } from '../lib/finance'
import { Modal } from '../components/Modal'
import { Toast } from '../components/Toast'

export function Treasury() {
  const [accounts, setAccounts] = useState<TreasuryAccount[]>([])
  const [transactions, setTransactions] = useState<TreasuryTransaction[]>([])
  const [toast, setToast] = useState<string | null>(null)
  const [showTransfer, setShowTransfer] = useState(false)
  const [showManual, setShowManual] = useState(false)
  const [showRecon, setShowRecon] = useState(false)
  const [transfer, setTransfer] = useState({
    fromAccountId: '',
    toAccountId: '',
    amount: 0,
    txDate: new Date().toISOString().slice(0, 10),
  })
  const [manual, setManual] = useState({
    accountId: '',
    direction: 'entrée' as 'entrée' | 'sortie',
    amount: 0,
    txDate: new Date().toISOString().slice(0, 10),
    note: '',
  })
  const [recon, setRecon] = useState({
    accountId: '',
    actualBalance: 0,
    note: '',
  })

  function flash(msg: string) {
    setToast(msg)
    window.setTimeout(() => setToast(null), 2800)
  }

  async function load() {
    const [a, t] = await Promise.all([
      api<{ accounts: TreasuryAccount[] }>('/api/treasury/accounts'),
      api<{ transactions: TreasuryTransaction[] }>('/api/treasury/transactions'),
    ])
    setAccounts(a.accounts)
    setTransactions(t.transactions)
    if (!transfer.fromAccountId && a.accounts[0]) {
      setTransfer((x) => ({
        ...x,
        fromAccountId: a.accounts[0]!.id,
        toAccountId: a.accounts[1]?.id || a.accounts[0]!.id,
      }))
    }
    if (!manual.accountId && a.accounts[0]) setManual((x) => ({ ...x, accountId: a.accounts[0]!.id }))
    if (!recon.accountId && a.accounts[0]) setRecon((x) => ({ ...x, accountId: a.accounts[0]!.id }))
  }

  useEffect(() => {
    void load().catch((e) => flash(e instanceof Error ? e.message : 'Erreur'))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const total = accounts.reduce((sum, a) => sum + a.balance, 0)

  async function onTransfer(e: FormEvent) {
    e.preventDefault()
    try {
      await api('/api/treasury/transfer', { method: 'POST', json: transfer })
      flash('Transfert enregistré (ni revenu ni dépense).')
      setShowTransfer(false)
      await load()
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Erreur')
    }
  }

  async function onManual(e: FormEvent) {
    e.preventDefault()
    try {
      await api('/api/treasury/manual', { method: 'POST', json: manual })
      flash('Mouvement manuel enregistré.')
      setShowManual(false)
      await load()
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Erreur')
    }
  }

  async function onRecon(e: FormEvent) {
    e.preventDefault()
    try {
      const res = await api<{
        reconciliation: { theoreticalBalance: number; actualBalance: number; variance: number }
      }>('/api/treasury/reconcile', { method: 'POST', json: recon })
      flash(
        `Rapprochement : théorique ${formatMoney(res.reconciliation.theoreticalBalance)} · écart ${formatMoney(res.reconciliation.variance)}`,
      )
      setShowRecon(false)
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Erreur')
    }
  }

  return (
    <>
      <header className="topbar">
        <div>
          <h1 className="page-title">Trésorerie</h1>
          <p className="page-subtitle">Caisse, Mobile Money, banque — total {formatMoney(total)}</p>
        </div>
        <div className="row-actions">
          <button type="button" className="btn btn-secondary" onClick={() => setShowManual(true)}>
            <Plus size={16} /> Entrée / sortie
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => setShowRecon(true)}>
            Rapprochement
          </button>
          <button type="button" className="btn btn-primary" onClick={() => setShowTransfer(true)}>
            <ArrowLeftRight size={16} /> Transfert
          </button>
        </div>
      </header>

      <section className="stats-row">
        {accounts.map((a) => (
          <article key={a.id} className="stat">
            <div className="stat-label">{a.name}</div>
            <div className="stat-value">{formatMoney(a.balance)}</div>
          </article>
        ))}
      </section>

      <section className="panel">
        <div className="panel-header">
          <h2 className="panel-title">Historique</h2>
        </div>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Date</th>
                <th>Compte</th>
                <th>Sens</th>
                <th>Montant</th>
                <th>Catégorie</th>
                <th>Réf.</th>
                <th>Statut</th>
              </tr>
            </thead>
            <tbody>
              {transactions.map((t) => {
                const account = accounts.find((a) => a.id === t.accountId)
                return (
                  <tr key={t.id} className={t.status === 'annulé' ? 'row-cancelled' : undefined}>
                    <td>{formatDate(t.txDate)}</td>
                    <td>{account?.name || t.accountId}</td>
                    <td>{t.direction}</td>
                    <td className="strong">{formatMoney(t.amount, { suffix: false })}</td>
                    <td>{t.category}</td>
                    <td>{t.reference || t.relatedSaleId || t.relatedExpenseId || '—'}</td>
                    <td>{t.status}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>

      {showTransfer && (
        <Modal title="Transfert entre comptes" onClose={() => setShowTransfer(false)}>
          <form onSubmit={onTransfer}>
            <div className="form-grid">
              <div className="field">
                <label>Depuis</label>
                <select
                  required
                  value={transfer.fromAccountId}
                  onChange={(e) => setTransfer({ ...transfer, fromAccountId: e.target.value })}
                >
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({formatMoney(a.balance)})
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Vers</label>
                <select
                  required
                  value={transfer.toAccountId}
                  onChange={(e) => setTransfer({ ...transfer, toAccountId: e.target.value })}
                >
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Montant</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={transfer.amount}
                  onChange={(e) => setTransfer({ ...transfer, amount: Number(e.target.value) || 0 })}
                />
              </div>
              <div className="field">
                <label>Date</label>
                <input
                  type="date"
                  required
                  value={transfer.txDate}
                  onChange={(e) => setTransfer({ ...transfer, txDate: e.target.value })}
                />
              </div>
            </div>
            <div className="modal-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setShowTransfer(false)}>
                Fermer
              </button>
              <button type="submit" className="btn btn-primary">
                Transférer
              </button>
            </div>
          </form>
        </Modal>
      )}

      {showManual && (
        <Modal title="Mouvement manuel" onClose={() => setShowManual(false)}>
          <form onSubmit={onManual}>
            <div className="form-grid">
              <div className="field">
                <label>Compte</label>
                <select
                  required
                  value={manual.accountId}
                  onChange={(e) => setManual({ ...manual, accountId: e.target.value })}
                >
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Sens</label>
                <select
                  value={manual.direction}
                  onChange={(e) => setManual({ ...manual, direction: e.target.value as 'entrée' | 'sortie' })}
                >
                  <option value="entrée">Entrée</option>
                  <option value="sortie">Sortie</option>
                </select>
              </div>
              <div className="field">
                <label>Montant</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={manual.amount}
                  onChange={(e) => setManual({ ...manual, amount: Number(e.target.value) || 0 })}
                />
              </div>
              <div className="field">
                <label>Date</label>
                <input
                  type="date"
                  required
                  value={manual.txDate}
                  onChange={(e) => setManual({ ...manual, txDate: e.target.value })}
                />
              </div>
              <div className="field full">
                <label>Note</label>
                <input value={manual.note} onChange={(e) => setManual({ ...manual, note: e.target.value })} />
              </div>
            </div>
            <div className="modal-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setShowManual(false)}>
                Fermer
              </button>
              <button type="submit" className="btn btn-primary">
                Enregistrer
              </button>
            </div>
          </form>
        </Modal>
      )}

      {showRecon && (
        <Modal title="Rapprochement de caisse" onClose={() => setShowRecon(false)}>
          <form onSubmit={onRecon}>
            <div className="form-grid">
              <div className="field">
                <label>Compte</label>
                <select
                  required
                  value={recon.accountId}
                  onChange={(e) => setRecon({ ...recon, accountId: e.target.value })}
                >
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} (théorique {formatMoney(a.balance)})
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Solde réel</label>
                <input
                  type="number"
                  required
                  value={recon.actualBalance}
                  onChange={(e) => setRecon({ ...recon, actualBalance: Number(e.target.value) || 0 })}
                />
              </div>
              <div className="field full">
                <label>Justification d’écart</label>
                <input value={recon.note} onChange={(e) => setRecon({ ...recon, note: e.target.value })} />
              </div>
            </div>
            <div className="modal-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setShowRecon(false)}>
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
