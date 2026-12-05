import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Download, KeyRound, Plus, Shield } from 'lucide-react'
import { PasswordField } from '../components/PasswordField'
import { api, getToken } from '../lib/api'
import { useAuth } from '../lib/auth'
import { useBoutique } from '../lib/store'
import {
  ALL_MODULES,
  ALL_ROLES,
  MODULE_LABELS,
  ROLE_ACCESS_MODES,
  ROLE_LABELS,
  isModuleAllowedForRole,
  isModuleLockedForRole,
  type AppRoute,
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

type PendingReset = {
  id: string
  userId: string
  username: string
  name: string
  role: UserRole
  createdAt: string
}

export function Users() {
  const {
    user: currentUser,
    users,
    roleAccess,
    addUser,
    updateUser,
    deleteUser,
    setRoleModuleAccess,
    applyRoleAccessMode,
  } = useAuth()
  const { activeLivreurs, data } = useBoutique()
  const isSuperAdmin = currentUser?.role === 'superadmin'
  const [query, setQuery] = useState('')
  const [show, setShow] = useState(false)
  const [editId, setEditId] = useState<string | null>(null)
  const [form, setForm] = useState(emptyForm)
  const [toast, setToast] = useState<string | null>(null)
  const [pendingResets, setPendingResets] = useState<PendingReset[]>([])
  const [resetBusyId, setResetBusyId] = useState<string | null>(null)
  const [exportBusy, setExportBusy] = useState(false)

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

  const loadPendingResets = useCallback(async () => {
    try {
      const res = await api<{ resets: PendingReset[] }>('/api/password-resets')
      setPendingResets(res.resets || [])
    } catch {
      setPendingResets([])
    }
  }, [])

  useEffect(() => {
    void loadPendingResets()
  }, [loadPendingResets])

  async function downloadExport() {
    setExportBusy(true)
    try {
      const res = await fetch('/api/export', {
        headers: { Authorization: `Bearer ${getToken()}` },
      })
      const text = await res.text()
      if (!res.ok) {
        let message = `Erreur ${res.status}`
        try {
          message = (JSON.parse(text) as { error?: string }).error || message
        } catch {
          /* keep status message */
        }
        throw new Error(message)
      }
      const blob = new Blob([text], { type: 'application/json;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `eclat-plus-export-${new Date().toISOString().slice(0, 10)}.json`
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
      flash('Export téléchargé.')
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Export impossible.')
    } finally {
      setExportBusy(false)
    }
  }

  async function resolveReset(id: string, action: 'approve' | 'reject') {
    setResetBusyId(id)
    try {
      await api(`/api/password-resets/${id}/${action}`, { method: 'POST' })
      flash(action === 'approve' ? 'Mot de passe mis à jour.' : 'Demande refusée.')
      await loadPendingResets()
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Action impossible.')
    } finally {
      setResetBusyId(null)
    }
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
      if (r.ok === false) {
        flash(r.error)
        return
      }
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
      if (r.ok === false) {
        flash(r.error)
        return
      }
      flash('Utilisateur créé.')
    }
    setShow(false)
  }

  return (
    <>
      <header className="topbar">
        <div>
          <h1 className="page-title">Utilisateurs</h1>
          <p className="page-subtitle">Comptes et modes d’accès par rôle</p>
        </div>
        <div className="row-actions">
          <button
            type="button"
            className="btn btn-secondary"
            disabled={exportBusy}
            onClick={() => void downloadExport()}
          >
            <Download size={16} /> {exportBusy ? 'Export…' : 'Exporter JSON'}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setEditId(null)
              setForm(emptyForm)
              setShow(true)
            }}
          >
            <Plus size={16} /> Nouvel utilisateur
          </button>
        </div>
      </header>

      {pendingResets.length > 0 && (
        <section className="panel" style={{ marginBottom: '1rem' }}>
          <div className="panel-header">
            <h2 className="panel-title">
              <KeyRound size={18} /> Réinitialisations en attente
            </h2>
          </div>
          <p className="muted" style={{ marginTop: 0 }}>
            Validez uniquement si vous avez confirmé l’identité de la personne (téléphone, en personne…).
          </p>
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Nom</th>
                  <th>Identifiant</th>
                  <th>Rôle</th>
                  <th>Demandé le</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {pendingResets.map((r) => (
                  <tr key={r.id}>
                    <td>{r.name}</td>
                    <td>{r.username}</td>
                    <td>{ROLE_LABELS[r.role] || r.role}</td>
                    <td>{new Date(r.createdAt).toLocaleString('fr-FR')}</td>
                    <td>
                      <div className="row-actions">
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={resetBusyId === r.id || (r.role === 'superadmin' && !isSuperAdmin)}
                          onClick={() => void resolveReset(r.id, 'approve')}
                        >
                          Valider
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={resetBusyId === r.id || (r.role === 'superadmin' && !isSuperAdmin)}
                          onClick={() => void resolveReset(r.id, 'reject')}
                        >
                          Refuser
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="panel">
        <div className="panel-header">
          <h2 className="panel-title">
            <Shield size={18} /> Modes d’accès
          </h2>
        </div>
        <p className="muted" style={{ marginTop: 0 }}>
          Chaque rôle a un mode recommandé. Vous pouvez affiner les modules autorisés, dans les limites du mode.
        </p>
        <div className="mode-grid">
          {ALL_ROLES.map((role) => {
            const mode = ROLE_ACCESS_MODES[role]
            const current = role === 'superadmin' ? mode.modules : roleAccess[role] || mode.modules
            return (
              <article key={role} className="mode-card">
                <div className="mode-card-head">
                  <div>
                    <div className="badge badge-info">{ROLE_LABELS[role]}</div>
                    <h3 className="mode-title">{mode.title}</h3>
                  </div>
                  {role !== 'superadmin' && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={async () => {
                        const r = await applyRoleAccessMode(role)
                        flash(r.ok === false ? r.error : `Mode « ${mode.title} » appliqué.`)
                      }}
                    >
                      Appliquer
                    </button>
                  )}
                </div>
                <p className="mode-summary">{mode.summary}</p>
                <ul className="mode-modules">
                  {ALL_MODULES.filter((route) => isModuleAllowedForRole(role, route)).map((route) => {
                    const checked = current.includes(route)
                    const locked = isModuleLockedForRole(role, route)
                    return (
                      <li key={route}>
                        <label className="checkbox-row">
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={locked}
                            onChange={(e) => void setRoleModuleAccess(role, route as AppRoute, e.target.checked)}
                          />
                          <span>{MODULE_LABELS[route]}</span>
                          {locked ? <span className="field-hint">requis</span> : null}
                        </label>
                      </li>
                    )
                  })}
                </ul>
              </article>
            )
          })}
        </div>
      </section>

      <section className="panel" style={{ marginTop: '1rem' }}>
        <input
          className="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Rechercher un compte…"
          style={{ marginBottom: '1rem' }}
        />
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Nom</th>
                <th>Identifiant</th>
                <th>Mode / rôle</th>
                <th>Statut</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((u) => (
                <tr key={u.id}>
                  <td className="strong">{u.name}</td>
                  <td>{u.username}</td>
                  <td>
                    <span className="badge badge-info">{ROLE_LABELS[u.role]}</span>
                    <div className="muted" style={{ fontSize: '0.8rem', marginTop: 4 }}>
                      {ROLE_ACCESS_MODES[u.role].title}
                    </div>
                  </td>
                  <td>{u.active ? 'Actif' : 'En attente'}</td>
                  <td>
                    <div className="row-actions">
                      {!u.active && (
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={async () => {
                            const r = await updateUser(u.id, { active: true })
                            flash(r.ok ? 'Compte activé.' : 'error' in r ? r.error : 'Erreur')
                          }}
                        >
                          Activer
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => {
                          setEditId(u.id)
                          setForm({
                            name: u.name,
                            username: u.username,
                            password: '',
                            role: u.role,
                            livreurId: u.livreurId || '',
                            active: u.active,
                          })
                          setShow(true)
                        }}
                      >
                        Modifier
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={async () => {
                          if (!confirm('Supprimer ?')) return
                          const r = await deleteUser(u.id)
                          flash(r.ok ? 'Supprimé.' : 'error' in r ? r.error : 'Erreur')
                        }}
                      >
                        Suppr.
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
        <Modal title={editId ? 'Modifier utilisateur' : 'Nouvel utilisateur'} onClose={() => setShow(false)}>
          <form onSubmit={onSubmit}>
            <div className="form-grid">
              <div className="field full">
                <label>Nom</label>
                <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>
              <div className="field">
                <label>Identifiant</label>
                <input
                  required
                  value={form.username}
                  onChange={(e) => setForm({ ...form, username: e.target.value })}
                />
              </div>
              <PasswordField
                label={editId ? 'Nouveau mot de passe' : 'Mot de passe'}
                required={!editId}
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                autoComplete="new-password"
                hint="12+ caractères, maj/min, chiffre, spécial"
              />
              <div className="field full">
                <label>Mode d’accès (rôle)</label>
                <select
                  value={form.role}
                  onChange={(e) => setForm({ ...form, role: e.target.value as UserRole })}
                >
                  {assignableRoles.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABELS[r]} — {ROLE_ACCESS_MODES[r].title}
                    </option>
                  ))}
                </select>
                <p className="field-hint">{ROLE_ACCESS_MODES[form.role].summary}</p>
              </div>
              {form.role === 'livreur' && (
                <div className="field full">
                  <label>Fiche livreur liée</label>
                  <select
                    required
                    value={form.livreurId}
                    onChange={(e) => setForm({ ...form, livreurId: e.target.value })}
                  >
                    <option value="">Choisir…</option>
                    {livreurOptions.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <label className="checkbox-row field full">
                <input
                  type="checkbox"
                  checked={form.active}
                  onChange={(e) => setForm({ ...form, active: e.target.checked })}
                />{' '}
                Actif
              </label>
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
      <Toast message={toast} />
    </>
  )
}
