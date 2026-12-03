import { useEffect, useState, type FormEvent } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { api, setToken } from '../lib/api'
import { useAuth } from '../lib/auth'

export function Login() {
  const { user, login, homePath, loading, refresh } = useAuth()
  const navigate = useNavigate()
  const [needsSetup, setNeedsSetup] = useState(false)
  const [name, setName] = useState('Super Admin')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [statusLoading, setStatusLoading] = useState(true)

  useEffect(() => {
    void api<{ needsSetup: boolean }>('/api/auth/setup-status')
      .then((r) => setNeedsSetup(r.needsSetup))
      .catch(() => setNeedsSetup(false))
      .finally(() => setStatusLoading(false))
  }, [])

  if (!loading && user) return <Navigate to={homePath} replace />

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      if (needsSetup) {
        const res = await api<{ token: string }>('/api/auth/setup', {
          method: 'POST',
          json: { name, username, password },
        })
        setToken(res.token)
        await refresh()
        navigate('/')
      } else {
        const result = await login(username, password)
        if (result.ok === false) {
          setError(result.error)
          return
        }
        navigate(homePath)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur.')
    } finally {
      setBusy(false)
    }
  }

  if (statusLoading || loading) {
    return (
      <div className="login-page">
        <p className="muted">Chargement…</p>
      </div>
    )
  }

  return (
    <div className="login-page">
      <form className="login-card" onSubmit={onSubmit}>
        <img src="/logo-eclat-plus.jpg" alt="ECLAT PLUS" width={88} height={88} />
        <h1>ECLAT PLUS</h1>
        <p className="muted">
          {needsSetup ? 'Création du premier Super Admin' : 'Connexion boutique cosmétique'}
        </p>
        {error && <p className="login-error" role="alert">{error}</p>}
        {needsSetup && (
          <div className="field">
            <label>Nom affiché</label>
            <input value={name} onChange={(e) => setName(e.target.value)} required />
          </div>
        )}
        <div className="field">
          <label>Identifiant</label>
          <input value={username} onChange={(e) => setUsername(e.target.value)} required autoFocus />
        </div>
        <div className="field">
          <label>Mot de passe{needsSetup ? ' (10+ caractères)' : ''}</label>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={needsSetup ? 10 : undefined}
          />
        </div>
        <button type="submit" className="btn btn-primary login-submit" disabled={busy}>
          {busy ? '…' : needsSetup ? 'Créer le compte' : 'Se connecter'}
        </button>
      </form>
    </div>
  )
}
