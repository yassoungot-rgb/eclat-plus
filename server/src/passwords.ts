import bcrypt from 'bcryptjs'
import { randomBytes } from 'node:crypto'

const ROUNDS = 12

export function hashPassword(plain: string): string {
  return bcrypt.hashSync(plain, ROUNDS)
}

export function isHashedPassword(stored: string): boolean {
  return /^\$2[aby]\$/.test(stored)
}

/** Bcrypt only — never accept legacy plaintext. */
export function verifyPassword(plain: string, stored: string): boolean {
  if (!isHashedPassword(stored)) return false
  return bcrypt.compareSync(plain, stored)
}

export function randomPassword(bytes = 18): string {
  return randomBytes(bytes).toString('base64url')
}

/** Strong password policy for admin / user creation. */
export function validatePasswordPolicy(plain: string): string | null {
  if (plain.length < 12) return 'Mot de passe : 12 caractères minimum.'
  if (!/[a-z]/.test(plain)) return 'Mot de passe : au moins une minuscule.'
  if (!/[A-Z]/.test(plain)) return 'Mot de passe : au moins une majuscule.'
  if (!/[0-9]/.test(plain)) return 'Mot de passe : au moins un chiffre.'
  if (!/[^A-Za-z0-9]/.test(plain)) return 'Mot de passe : au moins un caractère spécial.'
  return null
}
