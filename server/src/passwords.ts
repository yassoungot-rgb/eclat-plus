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
