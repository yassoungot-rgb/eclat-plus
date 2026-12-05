import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { PasswordField } from '../components/PasswordField'
import { useAuth } from '../lib/auth'

/** Modes affichés sur la page de garde (liste déroulante) — aucun identifiant prérempli. */
const ACCESS_MODES = [
  { id: 'superadmin', label: 'Super Admin' },
  { id: 'admin', label: 'Admin' },
  { id: 'livreur', label: 'Livreur' },
  { id: 'caissiere', label: 'Caissière' },
  { id: 'gerant', label: 'Gérant' },
] as const

type AccessModeId = (typeof ACCESS_MODES)[number]['id'] | ''

export function Login() {
  const { user, login, homePath, loading } = useAuth()
  const navigate = useNavigate()
  const [accessMode, setAccessMode] = useState<AccessModeId>('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  if (!loading && user) return <Navigate to={homePath} replace />

  function onAccessModeChange(modeId: AccessModeId) {
    setAccessMode(modeId)
    setError(null)
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    const result = await login(username, password)
    setBusy(false)
    if (result.ok === false) {
      setError(result.error)
      return
    }
    navigate(homePath)
  }

  if (loading) {
    return (
      <div className="login-page">
        <p className="muted">Chargement…</p>
      </div>
    )
  }

  return (
    <div className="login-page">
      <form className="login-card" onSubmit={onSubmit}>
        <img src="/logo-eclat-plus.jpg" alt="GEST-ECLAT+" width={88} height={88} />
        <h1>GEST-ECLAT+</h1>
        <p className="muted">ECLAT PLUS · web & mobile</p>
        {error && <p className="login-error" role="alert">{error}</p>}
        <div className="field">
          <label htmlFor="access-mode">Mode d’accès</label>
          <select
            id="access-mode"
            value={accessMode}
            onChange={(e) => onAccessModeChange(e.target.value as AccessModeId)}
            aria-label="Mode d’accès"
          >
            <option value="">Choisir un mode…</option>
            {ACCESS_MODES.map((mode) => (
              <option key={mode.id} value={mode.id}>
                {mode.label}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label>Identifiant</label>
          <input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            required
            autoFocus
            autoComplete="username"
          />
        </div>
        <PasswordField
          label="Mot de passe"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          autoComplete="current-password"
        />
        <p className="muted" style={{ margin: '-0.25rem 0 0', width: '100%', textAlign: 'right' }}>
          <Link to="/mot-de-passe-oublie">Mot de passe oublié ?</Link>
        </p>
        <button type="submit" className="btn btn-primary login-submit" disabled={busy}>
          {busy ? 'Connexion…' : 'Se connecter'}
        </button>
        <p className="muted" style={{ margin: 0 }}>
          Nouveau ? <Link to="/inscription">Créer un compte</Link>
        </p>
      </form>
    </div>
  )
}
