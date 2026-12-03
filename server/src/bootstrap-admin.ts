import { randomBytes } from 'node:crypto'
import { db } from './db.js'
import { hashPassword, validatePasswordPolicy } from './passwords.js'

/**
 * Provision the first Super Admin only from process env (never via public HTTP).
 * Required when the users table is empty:
 *   BOOTSTRAP_ADMIN_PASSWORD (strong policy)
 * Optional:
 *   BOOTSTRAP_ADMIN_USERNAME (default: admin)
 *   BOOTSTRAP_ADMIN_NAME (default: Super Admin)
 */
export function bootstrapAdminFromEnv() {
  const row = db.prepare('SELECT COUNT(*) AS c FROM users').get() as { c: number }
  if (row.c > 0) return

  const password = process.env.BOOTSTRAP_ADMIN_PASSWORD || ''
  if (!password) {
    console.warn(
      'ECLAT PLUS: aucun utilisateur. Définissez BOOTSTRAP_ADMIN_PASSWORD (secret serveur) pour créer le Super Admin au démarrage. Aucun setup HTTP public.',
    )
    return
  }

  const policyError = validatePasswordPolicy(password)
  if (policyError) {
    console.error(`ECLAT PLUS: BOOTSTRAP_ADMIN_PASSWORD invalide — ${policyError}`)
    return
  }

  const username = String(process.env.BOOTSTRAP_ADMIN_USERNAME || 'admin')
    .trim()
    .toLowerCase() || 'admin'
  const name = String(process.env.BOOTSTRAP_ADMIN_NAME || 'Super Admin').trim() || 'Super Admin'
  const t = new Date().toISOString()
  const id = `usr_${randomBytes(5).toString('hex')}`

  db.prepare(
    `INSERT INTO users (id, name, username, password, role, livreur_id, active, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'superadmin', NULL, 1, ?, ?)`,
  ).run(id, name, username, hashPassword(password), t, t)

  console.log(`ECLAT PLUS: Super Admin créé via env (username=${username}). Changez le mot de passe après première connexion.`)
}
