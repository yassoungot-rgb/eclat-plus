import { useMemo, useState, type FormEvent } from 'react'
import { Plus } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { useBoutique } from '../lib/store'
import {
  ALL_MODULES,
  ALL_ROLES,
  MODULE_LABELS,
  ROLE_LABELS,
  type AppRoute,
  type ManagedUser,
  type UserRole,
} from '../lib/roles'
import { Modal } from '../components/Modal'
import { Toast } from '../components/Toast'

const emptyForm = {
  name: '',
  username: '',
  password: '',
  role: 'vendeur' as UserRole,
  livreurId: '',
  active: true,
}

export function Users() {
  const { user: currentUser, users, roleAccess, addUser, updateUser, deleteUser, setRoleModuleAccess } = useAuth()
  const { activeLivreurs, data } = useBoutique()
  const isSuperAdmin = currentUser?.role === 'superadmin'
  const [query, setQuery] = useState('')
  const [show, setShow] = useState(false)
  const [editId, setEditId] = useState<string | null>(null)
  const [form, setForm] = useState(emptyForm)
  const [toast, setToast] = useState<string | null>(null)

  const assignableRoles = ALL_ROLES.filter((r) => r !== 'superadmin' || isSuperAdmin)
  const livreurOptions = useMemo(() => {
    const map = new Map(activeLivreurs.map((l) => [l.id, l]))
    for (const l of data.livreurs) if (!map.has(l.id)) map.set(l.id, l)
    return [...map.values()]
  }, [activeLivreurs, data.livreurs])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return users
    return users.filter((u) => `${u.name} ${u.username} ${ROLE_LABELS[u.role]}`.toLowerCase().includes(q))
  }, [users, query])

  function flash(msg: string) {
    setToast(msg)
    window.setTimeout(() => setToast(null), 2500)
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    const livreurId = form.role === 'livreur' ? form.livreurId : undefined
    if (editId) {
      const r = await updateUser(editId, {
        name: form.name,
        username: form.username,
        role: form.role,
        livreurId,
        active: form.active,
        ...(form.password.trim() ? { password: form.password } : {}),
      })
      if (r.ok === false) { flash(r.error); return }
      flash('Utilisateur mis à jour.')
    } else {
      const r = await addUser({
        name: form.name,
        username: form.username,
        password: form.password,
        role: form.role,
        livreurId,
        active: form.active,
      })
      if (r.ok === false) { flash(r.error); return }
      flash('Utilisateur créé.')
    }
    setShow(false)
  }

  return (
    <>
      <header className="topbar">
        <div>
          <h1 className="page-title">Utilisateurs</h1>
          <p className="page-subtitle">Comptes et accès modules</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => { setEditId(null); setForm(emptyForm); setShow(true) }}>
          <Plus size={16} /> Nouvel utilisateur
        </button>
      </header>

      <section className="panel">
        <input className="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Rechercher…" style={{ marginBottom: '1rem' }} />
        <div className="table-wrap">
          <table className="data">
            <thead><tr><th>Nom</th><th>Identifiant</th><th>Rôle</th><th>Statut</th><th></th></tr></thead>
            <tbody>
              {filtered.map((u) => (
                <tr key={u.id}>
                  <td className="strong">{u.name}</td>
                  <td>{u.username}</td>
                  <td><span className="badge badge-info">{ROLE_LABELS[u.role]}</span></td>
                  <td>{u.active ? 'Actif' : 'Inactif'}</td>
                  <td>
                    <div className="row-actions">
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => {
                        setEditId(u.id)
                        setForm({ name: u.name, username: u.username, password: '', role: u.role, livreurId: u.livreurId || '', active: u.active })
                        setShow(true)
                      }}>Modifier</button>
                      <button type="button" className="btn btn-danger btn-sm" onClick={async () => {
                        if (!confirm('Supprimer ?')) return
                        const r = await deleteUser(u.id)
                        flash(r.ok ? 'Supprimé.' : ('error' in r ? r.error : 'Erreur'))
                      }}>Suppr.</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel" style={{ marginTop: '1rem' }}>
        <h2 className="panel-title">Accès par rôle</h2>
        <div className="table-wrap">
          <table className="data role-matrix">
            <thead>
              <tr>
                <th>Module</th>
                {ALL_ROLES.map((role) => <th key={role}>{ROLE_LABELS[role]}</th>)}
              </tr>
            </thead>
            <tbody>
              {ALL_MODULES.map((route) => (
                <tr key={route}>
                  <td>{MODULE_LABELS[route]}</td>
                  {ALL_ROLES.map((role) => {
                    const checked = role === 'superadmin' || (roleAccess[role] || []).includes(route)
                    const locked = role === 'superadmin' || (role === 'admin' && route === '/utilisateurs')
                    return (
                      <td key={role}>
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={locked}
                          onChange={(e) => void setRoleModuleAccess(role, route as AppRoute, e.target.checked)}
                        />
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {show && (
        <Modal title={editId ? 'Modifier utilisateur' : 'Nouvel utilisateur'} onClose={() => setShow(false)}>
          <form onSubmit={onSubmit}>
            <div className="form-grid">
              <div className="field full"><label>Nom</label><input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
              <div className="field"><label>Identifiant</label><input required value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} /></div>
              <div className="field"><label>{editId ? 'Nouveau mot de passe' : 'Mot de passe'}</label><input type="password" required={!editId} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></div>
              <div className="field">
                <label>Rôle</label>
                <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as UserRole })}>
                  {assignableRoles.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
                </select>
              </div>
              {form.role === 'livreur' && (
                <div className="field full">
                  <label>Fiche livreur liée</label>
                  <select required value={form.livreurId} onChange={(e) => setForm({ ...form, livreurId: e.target.value })}>
                    <option value="">Choisir…</option>
                    {livreurOptions.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                  </select>
                </div>
              )}
              <label className="checkbox-row field full">
                <input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} /> Actif
              </label>
            </div>
            <div className="modal-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setShow(false)}>Annuler</button>
              <button type="submit" className="btn btn-primary">Enregistrer</button>
            </div>
          </form>
        </Modal>
      )}
      <Toast message={toast} />
    </>
  )
}
