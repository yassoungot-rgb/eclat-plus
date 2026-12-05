import { randomBytes } from 'node:crypto'
import { db } from './db.js'
import { hashPassword, validatePasswordPolicy } from './passwords.js'
import { ROLE_MODE_MODULES } from './role-modes.js'

function env(...keys: string[]) {
  for (const k of keys) {
    const v = process.env[k]
    if (v != null && String(v).trim() !== '') return String(v)
  }
  return ''
}

function resetRoleAccessDefaults(roles: string[]) {
  for (const role of roles) {
    const modules = ROLE_MODE_MODULES[role]
    if (!modules?.length) continue
    db.prepare('DELETE FROM role_access WHERE role = ?').run(role)
    const insert = db.prepare('INSERT OR IGNORE INTO role_access (role, route) VALUES (?, ?)')
    for (const route of modules) insert.run(role, route)
  }
}

/**
 * Provision / recover Super Admin from server env only.
 *   BOOTSTRAP_ADMIN_PASSWORD or ADMIN_PASSWORD
 *   BOOTSTRAP_ADMIN_USERNAME or ADMIN_LOGIN (default: admin ; live: yass2)
 *   BOOTSTRAP_ADMIN_NAME (default: Super Admin)
 */
export function bootstrapAdminFromEnv() {
  // Prefer ADMIN_* (login/password secrets) when both families are set.
  const password = env('ADMIN_PASSWORD', 'BOOTSTRAP_ADMIN_PASSWORD')
  const username =
    env('ADMIN_LOGIN', 'BOOTSTRAP_ADMIN_USERNAME').trim().toLowerCase() || 'admin'
  const name = env('BOOTSTRAP_ADMIN_NAME').trim() || 'Super Admin'

  if (!password) {
    const count = Number(db.prepare('SELECT COUNT(*) AS c FROM users').get()?.c || 0)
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

  const t = new Date().toISOString()
  const hashed = hashPassword(password)
  let target = db.prepare('SELECT id FROM users WHERE lower(username) = ?').get(username) as
    | { id: string }
    | undefined

  if (!target) {
    target = db
      .prepare(`SELECT id FROM users WHERE role = 'superadmin' ORDER BY created_at ASC LIMIT 1`)
      .get() as { id: string } | undefined
  }

  if (target) {
    db.prepare(
      `UPDATE users SET username = ?, password = ?, name = ?, role = 'superadmin',
       livreur_id = NULL, active = 1, updated_at = ? WHERE id = ?`,
    ).run(username, hashed, name, t, target.id)
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(target.id)
    console.log(`ECLAT PLUS: accès Super Admin réinitialisé via env (username=${username}).`)
  } else {
    const id = `usr_${randomBytes(5).toString('hex')}`
    db.prepare(
      `INSERT INTO users (id, name, username, password, role, livreur_id, active, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'superadmin', NULL, 1, ?, ?)`,
    ).run(id, name, username, hashed, t, t)
    console.log(`ECLAT PLUS: Super Admin créé via env (username=${username}).`)
  }

  resetRoleAccessDefaults(['superadmin', 'admin'])
  console.log('ECLAT PLUS: modes d’accès direction / gérance rétablis.')
}
