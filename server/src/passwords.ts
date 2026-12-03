import bcrypt from 'bcryptjs'
import { randomBytes } from 'node:crypto'

const ROUNDS = 10

export function hashPassword(plain: string): string {
  return bcrypt.hashSync(plain, ROUNDS)
}

export function isHashedPassword(stored: string): boolean {
  return /^\$2[aby]\$/.test(stored)
}

/** Verify plaintext against stored hash (or legacy plaintext, then migrate via callback). */
export function verifyPassword(plain: string, stored: string): boolean {
  if (isHashedPassword(stored)) return bcrypt.compareSync(plain, stored)
  return plain === stored
}

export function randomPassword(bytes = 12): string {
  return randomBytes(bytes).toString('base64url')
}
