import { useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { api, setToken } from '../lib/api'
import { useAuth } from '../lib/auth'
import { ROLE_LABELS, type UserRole } from '../lib/roles'

type SignupMode = {
  role: Exclude<UserRole, 'superadmin'>
  title: string
  summary: string
}

const FALLBACK_MODES: SignupMode[] = [
  {
    role: 'admin',
    title: 'Mode gérance',
    summary: 'Pilote stock, ventes, livraisons, livreurs, rapports et comptes.',
  },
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
  const { user, homePath, loading, refresh } = useAuth()
  const navigate = useNavigate()
  const [modes, setModes] = useState<SignupMode[]>(FALLBACK_MODES)
  const [name, setName] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [role, setRole] = useState<SignupMode['role']>('vendeur')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    void api<{ modes: SignupMode[] }>('/api/auth/signup-modes')
      .then((res) => {
        if (res.modes?.length) {
          setModes(res.modes)
          setRole(res.modes[0]!.role)
        }
      })
      .catch(() => {
        /* keep fallback */
      })
  }, [])

  if (!loading && user) return <Navigate to={homePath} replace />

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const res = await api<{ token: string }>('/api/auth/register', {
        method: 'POST',
        json: { name, username, password, role },
      })
      setToken(res.token)
      await refresh()
      navigate('/')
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

  const selected = modes.find((m) => m.role === role) || modes[0]

  return (
    <div className="login-page">
      <form className="login-card login-card-wide" onSubmit={onSubmit}>
        <img src="/logo-eclat-plus.jpg" alt="GEST-ECLAT+" width={88} height={88} />
        <h1>Créer un compte</h1>
        <p className="muted">Choisissez votre mode d’accès GEST-ECLAT+</p>
        {error && (
          <p className="login-error" role="alert">
            {error}
          </p>
        )}

        <div className="field full">
          <label>Mode d’accès</label>
          <div className="signup-modes" role="radiogroup" aria-label="Mode d’accès">
            {modes.map((mode) => (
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
          {busy ? 'Création…' : 'S’inscrire'}
        </button>
        <p className="muted" style={{ margin: 0 }}>
          Déjà un compte ? <Link to="/connexion">Se connecter</Link>
        </p>
      </form>
    </div>
  )
}
