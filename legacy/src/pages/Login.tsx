import { useState, type FormEvent } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { ROLE_LABELS } from '../lib/roles'

export function Login() {
  const { user, login, homePath, loading } = useAuth()
  const navigate = useNavigate()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  if (!loading && user) return <Navigate to={homePath} replace />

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

  return (
    <div className="login-page">
      <form className="login-card" onSubmit={onSubmit}>
        <img src="/logo-eclat-plus.jpg" alt="ECLAT PLUS" width={88} height={88} />
        <h1>ECLAT PLUS</h1>
        <p className="muted">Connexion boutique cosmétique</p>
        {error && <p className="login-error" role="alert">{error}</p>}
        <div className="field">
          <label>Identifiant</label>
          <input value={username} onChange={(e) => setUsername(e.target.value)} required autoFocus />
        </div>
        <div className="field">
          <label>Mot de passe</label>
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </div>
        <button type="submit" className="btn btn-primary login-submit" disabled={busy}>
          {busy ? 'Connexion…' : 'Se connecter'}
        </button>
        <div className="login-demos">
          <p className="muted">Comptes démo</p>
          <ul>
            {(['superadmin', 'admin', 'vendeur', 'stock', 'livreur'] as const).map((u) => (
              <li key={u}>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    setUsername(u === 'stock' ? 'stock' : u)
                    setPassword(u === 'stock' ? 'stock123' : `${u}123`)
                  }}
                >
                  {u} / {u === 'stock' ? 'stock123' : `${u}123`}
                  <strong>
                    {ROLE_LABELS[
                      u === 'stock' ? 'magasinier' : u === 'admin' ? 'admin' : (u as keyof typeof ROLE_LABELS)
                    ]}
                  </strong>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </form>
    </div>
  )
}
