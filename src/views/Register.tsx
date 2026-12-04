import { useState, type FormEvent } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { ROLE_LABELS, type UserRole } from '../lib/roles'

type SignupRole = Extract<UserRole, 'vendeur' | 'magasinier' | 'livreur'>

type SignupMode = {
  role: SignupRole
  title: string
  summary: string
}

/** Operational modes only — gérance / direction stay admin-managed. */
const SIGNUP_MODES: SignupMode[] = [
  {
    role: 'vendeur',
    title: 'Mode caisse',
    summary: 'Vend, consulte le stock utile, suit les livraisons et voit les rapports.',
  },
  {
    role: 'magasinier',
    title: 'Mode magasin',
    summary: 'Gère le stock : entrées, sorties, seuils et mouvements.',
  },
  {
    role: 'livreur',
    title: 'Mode livraison',
    summary: 'Suit ses courses et met à jour le statut jusqu’à « livrée ».',
  },
]

export function Register() {
  const { user, homePath, loading } = useAuth()
  const [name, setName] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [role, setRole] = useState<SignupRole>('vendeur')
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  if (!loading && user) return <Navigate to={homePath} replace />

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    setDone(null)
    try {
      const res = await api<{ pending?: boolean; message?: string }>('/api/auth/register', {
        method: 'POST',
        json: { name, username, password, role },
      })
      setDone(
        res.message ||
          'Demande enregistrée. Un gérant doit activer votre compte avant la connexion.',
      )
      setPassword('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Inscription impossible.')
    } finally {
      setBusy(false)
    }
  }

  if (loading) {
    return (
      <div className="login-page">
        <p className="muted">Chargement…</p>
      </div>
    )
  }

  const selected = SIGNUP_MODES.find((m) => m.role === role) || SIGNUP_MODES[0]

  return (
    <div className="login-page">
      <form className="login-card login-card-wide" onSubmit={onSubmit}>
        <img src="/logo-eclat-plus.jpg" alt="GEST-ECLAT+" width={88} height={88} />
        <h1>Demande d’accès</h1>
        <p className="muted">
          Choisissez un mode opérationnel. Un gérant validera votre compte.
        </p>
        {error && (
          <p className="login-error" role="alert">
            {error}
          </p>
        )}
        {done && (
          <p className="login-success" role="status">
            {done}
          </p>
        )}

        {!done && (
          <>
            <div className="field full">
              <label>Mode d’accès</label>
              <div className="signup-modes" role="radiogroup" aria-label="Mode d’accès">
                {SIGNUP_MODES.map((mode) => (
                  <label
                    key={mode.role}
                    className={`signup-mode${role === mode.role ? ' active' : ''}`}
                  >
                    <input
                      type="radio"
                      name="signup-role"
                      value={mode.role}
                      checked={role === mode.role}
                      onChange={() => setRole(mode.role)}
                    />
                    <span className="signup-mode-title">{mode.title}</span>
                    <span className="signup-mode-role">{ROLE_LABELS[mode.role]}</span>
                    <span className="signup-mode-summary">{mode.summary}</span>
                  </label>
                ))}
              </div>
              {selected && <p className="field-hint">{selected.summary}</p>}
            </div>

            <div className="field">
              <label>Nom affiché</label>
              <input value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
            </div>
            <div className="field">
              <label>Identifiant</label>
              <input
                value={username}
                onChange={(e) => setUsername(e.target.value.toLowerCase())}
                required
                minLength={3}
                autoComplete="username"
              />
            </div>
            <div className="field">
              <label>Mot de passe</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={12}
                autoComplete="new-password"
              />
              <span className="field-hint">12+ caractères, majuscule, minuscule, chiffre, spécial.</span>
            </div>

            <button type="submit" className="btn btn-primary login-submit" disabled={busy}>
              {busy ? 'Envoi…' : 'Envoyer la demande'}
            </button>
          </>
        )}
        <p className="muted" style={{ margin: 0 }}>
          {done ? (
            <Link to="/connexion">Retour à la connexion</Link>
          ) : (
            <>
              Déjà un compte ? <Link to="/connexion">Se connecter</Link>
            </>
          )}
        </p>
      </form>
    </div>
  )
}
