import { randomBytes } from 'node:crypto'
import { db } from './db.js'
import { hashPassword, validatePasswordPolicy, verifyPassword } from './passwords.js'
import { ROLE_MODE_MODULES } from './role-modes.js'

function env(...keys: string[]) {
  for (const k of keys) {
    const v = process.env[k]
    if (v != null && String(v).trim() !== '') return String(v)
  }
  return ''
}

/** Seed default modules only when a role has no rows yet — never wipe custom access. */
function ensureRoleAccessDefaults(roles: string[]) {
  for (const role of roles) {
    const modules = ROLE_MODE_MODULES[role]
    if (!modules?.length) continue
    const count = Number(
      (db.prepare('SELECT COUNT(*) AS c FROM role_access WHERE role = ?').get(role) as { c: number })?.c ||
        0,
    )
    if (count > 0) continue
    const insert = db.prepare('INSERT OR IGNORE INTO role_access (role, route) VALUES (?, ?)')
    for (const route of modules) insert.run(role, route)
  }
}

/**
 * Provision / recover Super Admin from server env only.
 * Re-syncs password only when env credentials differ — keeps sessions across restarts.
 */
export function bootstrapAdminFromEnv() {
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
  let target = db
    .prepare('SELECT id, username, password, name, role, active FROM users WHERE lower(username) = ?')
    .get(username) as
    | { id: string; username: string; password: string; name: string; role: string; active: number }
    | undefined

  if (!target) {
    target = db
      .prepare(
        `SELECT id, username, password, name, role, active FROM users WHERE role = 'superadmin' ORDER BY created_at ASC LIMIT 1`,
      )
      .get() as
      | { id: string; username: string; password: string; name: string; role: string; active: number }
      | undefined
  }

  if (target) {
    const alreadyOk =
      String(target.username).toLowerCase() === username &&
      String(target.role) === 'superadmin' &&
      Number(target.active) === 1 &&
      String(target.name) === name &&
      verifyPassword(password, String(target.password || ''))

    if (alreadyOk) {
      console.log(`ECLAT PLUS: Super Admin env déjà à jour (username=${username}) — sessions conservées.`)
    } else {
      const hashed = hashPassword(password)
      db.prepare(
        `UPDATE users SET username = ?, password = ?, name = ?, role = 'superadmin',
         livreur_id = NULL, active = 1, updated_at = ? WHERE id = ?`,
      ).run(username, hashed, name, t, target.id)
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(target.id)
      console.log(`ECLAT PLUS: accès Super Admin réinitialisé via env (username=${username}).`)
    }
  } else {
    const hashed = hashPassword(password)
    const id = `usr_${randomBytes(5).toString('hex')}`
    db.prepare(
      `INSERT INTO users (id, name, username, password, role, livreur_id, active, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'superadmin', NULL, 1, ?, ?)`,
    ).run(id, name, username, hashed, t, t)
    console.log(`ECLAT PLUS: Super Admin créé via env (username=${username}).`)
  }

  ensureRoleAccessDefaults(['superadmin', 'admin'])
}
