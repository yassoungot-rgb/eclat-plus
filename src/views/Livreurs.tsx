import { useMemo, useState, type FormEvent } from 'react'
import { Plus } from 'lucide-react'
import { api } from '../lib/api'
import { useBoutique } from '../lib/store'
import {
  CI_PHONE_HINT,
  CI_PHONE_LENGTH,
  CI_PHONE_PATTERN,
  ciPhoneError,
  normalizeCiPhone,
} from '../lib/phone'
import type { Livreur } from '../types'
import { Modal } from '../components/Modal'
import { Toast } from '../components/Toast'

const empty = {
  name: '',
  birthDate: '',
  residence: '',
  contact1: '',
  contact2: '',
  idNumber: '',
  licenseNumber: '',
  activityStartDate: '',
  emergencyContactName: '',
  emergencyContactPhone: '',
  note: '',
  active: true,
}

export function Livreurs() {
  const { data, addLivreur, updateLivreur, deleteLivreur } = useBoutique()
  const [query, setQuery] = useState('')
  const [show, setShow] = useState(false)
  const [editId, setEditId] = useState<string | null>(null)
  const [form, setForm] = useState(empty)
  const [toast, setToast] = useState<string | null>(null)

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return data.livreurs
    return data.livreurs.filter((l) => `${l.name} ${l.contact1}`.toLowerCase().includes(q))
  }, [data.livreurs, query])

  function flash(msg: string) {
    setToast(msg)
    window.setTimeout(() => setToast(null), 2500)
  }

  async function openEdit(l: Livreur) {
    setEditId(l.id)
    setShow(true)
    // List is redacted — load full fiche only for this edit (admin API).
    try {
      const res = await api<{ livreur: Livreur }>(`/api/livreurs/${l.id}`)
      const full = res.livreur
      setForm({
        name: full.name,
        birthDate: full.birthDate,
        residence: full.residence,
        contact1: full.contact1,
        contact2: full.contact2,
        idNumber: full.idNumber,
        licenseNumber: full.licenseNumber,
        activityStartDate: full.activityStartDate,
        emergencyContactName: full.emergencyContactName,
        emergencyContactPhone: full.emergencyContactPhone,
        note: full.note || '',
        active: full.active,
      })
    } catch (e) {
      setShow(false)
      setEditId(null)
      flash(e instanceof Error ? e.message : 'Impossible de charger la fiche livreur.')
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    const c1 = normalizeCiPhone(form.contact1)
    const err1 = ciPhoneError(c1, 'Contact 1', { required: true })
    if (err1) return flash(err1)
    if (form.contact2) {
      const err2 = ciPhoneError(normalizeCiPhone(form.contact2), 'Contact 2')
      if (err2) return flash(err2)
    }
    if (form.emergencyContactPhone) {
      const errE = ciPhoneError(normalizeCiPhone(form.emergencyContactPhone), 'Contact urgence')
      if (errE) return flash(errE)
    }
    const payload = {
      ...form,
      contact1: c1,
      contact2: normalizeCiPhone(form.contact2),
      emergencyContactPhone: normalizeCiPhone(form.emergencyContactPhone),
    }
    if (editId) {
      await updateLivreur(editId, payload)
      flash('Livreur mis à jour.')
    } else {
      const r = await addLivreur(payload)
      if (r.ok === false) { flash(r.error); return }
      flash('Livreur créé.')
    }
    setShow(false)
  }

  return (
    <>
      <header className="topbar">
        <div>
          <h1 className="page-title">Livreurs</h1>
          <p className="page-subtitle">{data.livreurs.length} fiche(s)</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => { setEditId(null); setForm(empty); setShow(true) }}>
          <Plus size={16} /> Nouveau livreur
        </button>
      </header>
      <section className="panel">
        <input className="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Rechercher…" style={{ marginBottom: '1rem' }} />
        <div className="table-wrap">
          <table className="data">
            <thead><tr><th>Nom</th><th>Contact</th><th>Statut</th><th></th></tr></thead>
            <tbody>
              {filtered.map((l) => (
                <tr key={l.id}>
                  <td className="strong">{l.name}</td>
                  <td>{l.contact1 || '—'}</td>
                  <td><span className={`badge ${l.active ? 'badge-ok' : 'badge-warn'}`}>{l.active ? 'Actif' : 'Inactif'}</span></td>
                  <td>
                    <div className="row-actions">
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => openEdit(l)}>Modifier</button>
                      <button type="button" className="btn btn-danger btn-sm" onClick={async () => { if (confirm('Supprimer ?')) { await deleteLivreur(l.id); flash('Supprimé.') } }}>Suppr.</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {show && (
        <Modal title={editId ? 'Modifier livreur' : 'Nouveau livreur'} onClose={() => setShow(false)} wide>
          <form onSubmit={onSubmit}>
            <div className="form-grid">
              <div className="field full"><label>Noms et prénoms</label><input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
              <div className="field"><label>Date de naissance</label><input type="date" value={form.birthDate} onChange={(e) => setForm({ ...form, birthDate: e.target.value })} /></div>
              <div className="field"><label>Résidence</label><input value={form.residence} onChange={(e) => setForm({ ...form, residence: e.target.value })} /></div>
              <div className="field">
                <label>Contact 1</label>
                <input required pattern={CI_PHONE_PATTERN} maxLength={CI_PHONE_LENGTH} value={form.contact1} onChange={(e) => setForm({ ...form, contact1: normalizeCiPhone(e.target.value) })} title={CI_PHONE_HINT} />
              </div>
              <div className="field">
                <label>Contact 2</label>
                <input pattern={CI_PHONE_PATTERN} maxLength={CI_PHONE_LENGTH} value={form.contact2} onChange={(e) => setForm({ ...form, contact2: normalizeCiPhone(e.target.value) })} />
              </div>
              <div className="field"><label>N° pièce</label><input value={form.idNumber} onChange={(e) => setForm({ ...form, idNumber: e.target.value })} /></div>
              <div className="field"><label>N° permis</label><input value={form.licenseNumber} onChange={(e) => setForm({ ...form, licenseNumber: e.target.value })} /></div>
              <div className="field"><label>Début activité</label><input type="date" value={form.activityStartDate} onChange={(e) => setForm({ ...form, activityStartDate: e.target.value })} /></div>
              <div className="field"><label>Urgence — nom</label><input value={form.emergencyContactName} onChange={(e) => setForm({ ...form, emergencyContactName: e.target.value })} /></div>
              <div className="field">
                <label>Urgence — contact</label>
                <input pattern={CI_PHONE_PATTERN} maxLength={CI_PHONE_LENGTH} value={form.emergencyContactPhone} onChange={(e) => setForm({ ...form, emergencyContactPhone: normalizeCiPhone(e.target.value) })} />
              </div>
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
