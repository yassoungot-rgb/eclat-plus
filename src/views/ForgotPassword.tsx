import { useState, type FormEvent } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { PasswordField } from '../components/PasswordField'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'

export function ForgotPassword() {
  const { user, homePath, loading } = useAuth()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  if (!loading && user) return <Navigate to={homePath} replace />

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    setDone(null)
    if (password !== confirmPassword) {
      setError('Les mots de passe ne correspondent pas.')
      setBusy(false)
      return
    }
    try {
      const res = await api<{ pending?: boolean; message?: string }>('/api/auth/forgot-password', {
        method: 'POST',
        json: { username, password, confirmPassword },
      })
      setDone(
        res.message ||
          'Demande enregistrée. Un gérant doit la valider avant la connexion avec le nouveau mot de passe.',
      )
      setPassword('')
      setConfirmPassword('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demande impossible.')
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

  return (
    <div className="login-page">
      <form className="login-card" onSubmit={onSubmit}>
        <img src="/logo-eclat-plus.jpg" alt="GEST-ECLAT+" width={88} height={88} />
        <h1>Mot de passe oublié</h1>
        <p className="muted">
          Choisissez un nouveau mot de passe. Un gérant ou Super Admin validera la demande.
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
            <div className="field">
              <label htmlFor="forgot-username">Identifiant</label>
              <input
                id="forgot-username"
                value={username}
                onChange={(e) => setUsername(e.target.value.toLowerCase())}
                required
                minLength={3}
                autoFocus
                autoComplete="username"
              />
            </div>
            <PasswordField
              label="Nouveau mot de passe"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={12}
              autoComplete="new-password"
              hint="12+ caractères, majuscule, minuscule, chiffre, spécial."
            />
            <PasswordField
              label="Confirmer le mot de passe"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
              minLength={12}
              autoComplete="new-password"
            />
            <button type="submit" className="btn btn-primary login-submit" disabled={busy}>
              {busy ? 'Envoi…' : 'Demander la réinitialisation'}
            </button>
          </>
        )}

        <p className="muted" style={{ margin: 0 }}>
          <Link to="/connexion">Retour à la connexion</Link>
        </p>
      </form>
    </div>
  )
}
