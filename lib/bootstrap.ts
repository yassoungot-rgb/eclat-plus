import { randomBytes } from 'node:crypto'
import { sql, sqlOne } from './db'
import { hashPassword, validatePasswordPolicy } from './passwords'

function env(...keys: string[]) {
  for (const k of keys) {
    const v = process.env[k]
    if (v != null && String(v).trim() !== '') return String(v)
  }
  return ''
}

let bootstrapped = false

/** Provision / sync Super Admin from server env only. */
export async function bootstrapAdminFromEnv() {
  if (bootstrapped) return
  bootstrapped = true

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
    return
  }

  const policyError = validatePasswordPolicy(password)
  if (policyError) {
    console.error(`ECLAT PLUS: mot de passe bootstrap invalide — ${policyError}`)
    return
  }

  const existing = await sqlOne<{ id: string }>('SELECT id FROM users WHERE lower(username) = $1', [username])
  const t = new Date().toISOString()
  const hashed = hashPassword(password)

  if (existing) {
    await sql(
      'UPDATE users SET password = $1, name = $2, role = $3, active = 1, updated_at = $4 WHERE id = $5',
      [hashed, name, 'superadmin', t, existing.id],
    )
    console.log(`ECLAT PLUS: Super Admin synchronisé via env (username=${username}).`)
    return
  }

  const count = Number((await sqlOne<{ c: string | number }>('SELECT COUNT(*)::int AS c FROM users'))?.c || 0)
  if (count > 0) {
    console.warn(
      `ECLAT PLUS: utilisateurs déjà présents; username bootstrap "${username}" absent — pas de création automatique.`,
    )
    return
  }

  const id = `usr_${randomBytes(5).toString('hex')}`
  await sql(
    `INSERT INTO users (id, name, username, password, role, livreur_id, active, created_at, updated_at)
     VALUES ($1, $2, $3, $4, 'superadmin', NULL, 1, $5, $6)`,
    [id, name, username, hashed, t, t],
  )
  console.log(`ECLAT PLUS: Super Admin créé via env (username=${username}).`)
}
