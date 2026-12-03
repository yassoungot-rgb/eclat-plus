import { randomBytes } from 'node:crypto'
import { db } from './db.js'
import { hashPassword, validatePasswordPolicy } from './passwords.js'

function env(...keys: string[]) {
  for (const k of keys) {
    const v = process.env[k]
    if (v != null && String(v).trim() !== '') return String(v)
  }
  return ''
}

/**
 * Provision / sync Super Admin from server env only (never via public HTTP).
 *
 * Password (required to create or sync):
 *   BOOTSTRAP_ADMIN_PASSWORD or ADMIN_PASSWORD
 * Username:
 *   BOOTSTRAP_ADMIN_USERNAME or ADMIN_LOGIN (default: admin)
 * Name:
 *   BOOTSTRAP_ADMIN_NAME (default: Super Admin)
 *
 * If the username already exists, password/name are updated from env so a
 * redeploy with corrected secrets restores login without a public setup route.
 */
export function bootstrapAdminFromEnv() {
  // Prefer ADMIN_* (login/password secrets) when both families are set.
  const password = env('ADMIN_PASSWORD', 'BOOTSTRAP_ADMIN_PASSWORD')
  const username =
    env('ADMIN_LOGIN', 'BOOTSTRAP_ADMIN_USERNAME').trim().toLowerCase() || 'admin'
  const name = env('BOOTSTRAP_ADMIN_NAME').trim() || 'Super Admin'

  if (!password) {
    const count = (db.prepare('SELECT COUNT(*) AS c FROM users').get() as { c: number }).c
    if (count === 0) {
      console.warn(
        'ECLAT PLUS: aucun utilisateur. Définissez BOOTSTRAP_ADMIN_PASSWORD (ou ADMIN_PASSWORD) pour créer le Super Admin au démarrage. Aucun setup HTTP public.',
      )
    }
    return
  }

  const policyError = validatePasswordPolicy(password)
  if (policyError) {
    console.error(`ECLAT PLUS: mot de passe bootstrap invalide — ${policyError}`)
    return
  }

  const existing = db
    .prepare('SELECT id FROM users WHERE lower(username) = ?')
    .get(username) as { id: string } | undefined
  const t = new Date().toISOString()
  const hashed = hashPassword(password)

  if (existing) {
    db.prepare('UPDATE users SET password = ?, name = ?, role = ?, active = 1, updated_at = ? WHERE id = ?').run(
      hashed,
      name,
      'superadmin',
      t,
      existing.id,
    )
    console.log(`ECLAT PLUS: Super Admin synchronisé via env (username=${username}).`)
    return
  }

  const count = (db.prepare('SELECT COUNT(*) AS c FROM users').get() as { c: number }).c
  if (count > 0) {
    // Other users exist but this bootstrap username does not — do not invent a second takeover admin.
    console.warn(
      `ECLAT PLUS: utilisateurs déjà présents; username bootstrap "${username}" absent — pas de création automatique.`,
    )
    return
  }

  const id = `usr_${randomBytes(5).toString('hex')}`
  db.prepare(
    `INSERT INTO users (id, name, username, password, role, livreur_id, active, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'superadmin', NULL, 1, ?, ?)`,
  ).run(id, name, username, hashed, t, t)

  console.log(`ECLAT PLUS: Super Admin créé via env (username=${username}).`)
}
