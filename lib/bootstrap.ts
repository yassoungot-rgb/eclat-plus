import { randomBytes } from 'node:crypto'
import { sql, sqlOne } from './db'
import { hashPassword, validatePasswordPolicy } from './passwords'
import { ROLE_MODE_MODULES } from './role-modes'
import { runtimeEnv } from './runtime-env'

function env(...keys: string[]) {
  for (const k of keys) {
    const v = runtimeEnv(k)
    if (v !== '') return v
  }
  return ''
}

let bootstrapped = false

async function resetRoleAccessDefaults(roles: string[]) {
  for (const role of roles) {
    const modules = ROLE_MODE_MODULES[role]
    if (!modules?.length) continue
    await sql('DELETE FROM role_access WHERE role = $1', [role])
    for (const route of modules) {
      await sql('INSERT INTO role_access (role, route) VALUES ($1, $2) ON CONFLICT DO NOTHING', [
        role,
        route,
      ])
    }
  }
}

/**
 * Provision / recover Super Admin from server env secrets only.
 * Always re-syncs password + active status when ADMIN_PASSWORD (or BOOTSTRAP_*) is set,
 * so a republish with secrets reinitializes admin access after lockout.
 */
export async function bootstrapAdminFromEnv() {
  if (bootstrapped) return

  const password = env('ADMIN_PASSWORD', 'BOOTSTRAP_ADMIN_PASSWORD')
  const username =
    env('ADMIN_LOGIN', 'BOOTSTRAP_ADMIN_USERNAME').trim().toLowerCase() || 'admin'
  const name = env('BOOTSTRAP_ADMIN_NAME').trim() || 'Super Admin'

  if (!password) {
    const count = Number((await sqlOne<{ c: string | number }>('SELECT COUNT(*)::int AS c FROM users'))?.c || 0)
    if (count === 0) {
      console.warn(
        'ECLAT PLUS: aucun utilisateur. Définissez BOOTSTRAP_ADMIN_PASSWORD (ou ADMIN_PASSWORD) pour créer le Super Admin au démarrage.',
      )
    }
    bootstrapped = true
    return
  }

  const policyError = validatePasswordPolicy(password)
  if (policyError) {
    console.error(`ECLAT PLUS: mot de passe bootstrap invalide — ${policyError}`)
    // Do not mark bootstrapped: a later republish with a valid secret can retry.
    return
  }

  const t = new Date().toISOString()
  const hashed = hashPassword(password)

  let target = await sqlOne<{ id: string }>('SELECT id FROM users WHERE lower(username) = $1', [
    username,
  ])

  // Recovery: bootstrap username missing — reclaim an existing Super Admin, else create one.
  if (!target) {
    const orphan = await sqlOne<{ id: string }>(
      `SELECT id FROM users WHERE role = 'superadmin' ORDER BY created_at ASC LIMIT 1`,
    )
    if (orphan) {
      target = orphan
    }
  }

  if (target) {
    await sql(
      `UPDATE users SET username = $1, password = $2, name = $3, role = 'superadmin',
       livreur_id = NULL, active = 1, updated_at = $4 WHERE id = $5`,
      [username, hashed, name, t, target.id],
    )
    await sql('DELETE FROM sessions WHERE user_id = $1', [target.id])
    console.log(`ECLAT PLUS: accès Super Admin réinitialisé via env (username=${username}).`)
  } else {
    const id = `usr_${randomBytes(5).toString('hex')}`
    await sql(
      `INSERT INTO users (id, name, username, password, role, livreur_id, active, created_at, updated_at)
       VALUES ($1, $2, $3, $4, 'superadmin', NULL, 1, $5, $6)`,
      [id, name, username, hashed, t, t],
    )
    console.log(`ECLAT PLUS: Super Admin créé via env (username=${username}).`)
  }

  // Reapply default module access for direction + gérance.
  await resetRoleAccessDefaults(['superadmin', 'admin'])
  console.log('ECLAT PLUS: modes d’accès direction / gérance rétablis.')
  bootstrapped = true
}
