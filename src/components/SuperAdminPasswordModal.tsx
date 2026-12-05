import { useState, type FormEvent } from 'react'
import { Modal } from './Modal'
import { PasswordField } from './PasswordField'

export function SuperAdminPasswordModal({
  title,
  message,
  confirmLabel = 'Confirmer',
  onCancel,
  onConfirm,
}: {
  title: string
  message: string
  confirmLabel?: string
  onCancel: () => void
  onConfirm: (password: string) => Promise<void> | void
}) {
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!password.trim()) {
      setError('Mot de passe Super Admin requis.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      await onConfirm(password)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Échec de la confirmation.')
      setBusy(false)
      return
    }
    setBusy(false)
  }

  return (
    <Modal title={title} onClose={onCancel}>
      <form onSubmit={submit} className="form-grid">
        <p className="muted" style={{ margin: 0 }}>
          {message}
        </p>
        <PasswordField
          label="Mot de passe Super Admin"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
          required
        />
        {error && <p className="form-error">{error}</p>}
        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={busy}>
            Annuler
          </button>
          <button type="submit" className="btn btn-danger" disabled={busy}>
            {busy ? 'Vérification…' : confirmLabel}
          </button>
        </div>
      </form>
    </Modal>
  )
}
