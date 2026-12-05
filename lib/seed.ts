import { randomBytes } from 'node:crypto'
import { sql, sqlOne, withTransaction } from './db'
import { hashPassword, isHashedPassword, randomPassword } from './passwords'
import { ROLE_MODE_MODULES } from './role-modes'

const DEMO_LIVREUR_ID = 'liv_jean'

function id(prefix: string) {
  return `${prefix}_${randomBytes(4).toString('hex')}`
}

let seeded = false

export async function scrubPlaintextPasswords() {
  const rows = await sql<{ id: string; password: string }>('SELECT id, password FROM users')
  const t = new Date().toISOString()
  let n = 0
  for (const row of rows) {
    if (!isHashedPassword(row.password)) {
      await sql('UPDATE users SET password = $1, updated_at = $2 WHERE id = $3', [
        hashPassword(randomPassword()),
        t,
        row.id,
      ])
      n++
    }
  }
  if (n > 0) console.log(`ECLAT PLUS: invalidated ${n} plaintext password(s).`)
}

export async function seedIfEmpty() {
  if (seeded) return

  const accessCount = Number((await sqlOne<{ c: string | number }>('SELECT COUNT(*)::int AS c FROM role_access'))?.c || 0)
  const productCount = Number((await sqlOne<{ c: string | number }>('SELECT COUNT(*)::int AS c FROM products'))?.c || 0)
  const livreurCount = Number((await sqlOne<{ c: string | number }>('SELECT COUNT(*)::int AS c FROM livreurs'))?.c || 0)
  const metaSale = await sqlOne<{ value: string }>('SELECT value FROM meta WHERE key = $1', ['sale_sequence'])
  const t = new Date().toISOString()

  await withTransaction(async (q) => {
    if (accessCount === 0) {
      for (const [role, routes] of Object.entries(ROLE_MODE_MODULES)) {
        for (const route of routes) {
          await q('INSERT INTO role_access (role, route) VALUES ($1, $2) ON CONFLICT DO NOTHING', [role, route])
        }
      }
    }

    if (livreurCount === 0) {
      const livreurNames = ['Jean Livreur', 'Livreur boutique', 'Yango', 'Gozem', 'Moto-taxi', 'Course privée']
      for (const name of livreurNames) {
        await q(
          `INSERT INTO livreurs (id, name, birth_date, residence, contact1, contact2, id_number, license_number,
            activity_start_date, emergency_contact_name, emergency_contact_phone, active, created_at, updated_at)
           VALUES ($1, $2, '', '', '', '', '', '', '', '', '', 1, $3, $3)`,
          [name === 'Jean Livreur' ? DEMO_LIVREUR_ID : id('liv'), name, t],
        )
      }
    }

    if (productCount === 0) {
      const products = [
        { name: 'Sérum Vitamine C Éclat', brand: 'Éclait Lab', category: 'soins', sku: 'SOI-VC-30', price: 18500, cost: 9200, quantity: 24, low: 8, unit: 'flacon' },
        { name: 'Crème hydratante karité', brand: 'Baobab Soft', category: 'corps', sku: 'COR-KAR-200', price: 9500, cost: 4200, quantity: 6, low: 5, unit: 'pot' },
        { name: 'Rouge à lèvres mat', brand: 'Glow CI', category: 'maquillage', sku: 'MAQ-RA-01', price: 7500, cost: 3100, quantity: 18, low: 6, unit: 'unité' },
        { name: 'Parfum Éclat Nuit', brand: 'Éclait Lab', category: 'parfum', sku: 'PAR-EN-50', price: 24500, cost: 12000, quantity: 10, low: 3, unit: 'flacon' },
        { name: 'Huile capillaire coco', brand: 'AfroCare', category: 'cheveux', sku: 'CHE-CO-100', price: 6800, cost: 2800, quantity: 4, low: 5, unit: 'flacon' },
        { name: 'Masque argile verte', brand: 'Éclait Lab', category: 'soins', sku: 'SOI-ARG-75', price: 8900, cost: 4000, quantity: 15, low: 5, unit: 'tube' },
      ]
      for (const p of products) {
        const pid = id('prd')
        await q(
          `INSERT INTO products (id, name, brand, category, sku, price, cost, quantity, low_stock_threshold, unit, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $11)`,
          [pid, p.name, p.brand, p.category, p.sku, p.price, p.cost, p.quantity, p.low, p.unit, t],
        )
        await q(
          `INSERT INTO movements (id, product_id, type, quantity, previous_quantity, new_quantity, note, created_at)
           VALUES ($1, $2, 'entrée', $3, 0, $3, 'Stock initial', $4)`,
          [id('mov'), pid, p.quantity, t],
        )
      }
    }

    if (!metaSale) {
      await q('INSERT INTO meta (key, value) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING', ['sale_sequence', '1'])
    }
  })
  seeded = true
}
