import { randomBytes } from 'node:crypto'
import { db } from './db.js'
import { hashPassword, isHashedPassword, randomPassword } from './passwords.js'

const DEMO_LIVREUR_ID = 'liv_jean'

function id(prefix: string) {
  return `${prefix}_${randomBytes(4).toString('hex')}`
}

export const DEFAULT_ROUTES: Record<string, string[]> = {
  superadmin: ['/', '/stock', '/ventes', '/livraisons', '/livreurs', '/rapports', '/utilisateurs'],
  admin: ['/', '/stock', '/ventes', '/livraisons', '/livreurs', '/rapports', '/utilisateurs'],
  vendeur: ['/', '/stock', '/ventes', '/livraisons', '/rapports'],
  magasinier: ['/', '/stock'],
  livreur: ['/', '/livraisons'],
}

/** Invalidate any leftover plaintext passwords (old demos). Forces reset via admin/setup. */
export function scrubPlaintextPasswords() {
  const rows = db.prepare('SELECT id, password FROM users').all() as { id: string; password: string }[]
  const update = db.prepare('UPDATE users SET password = ?, updated_at = ? WHERE id = ?')
  const t = new Date().toISOString()
  let n = 0
  for (const row of rows) {
    if (!isHashedPassword(row.password)) {
      update.run(hashPassword(randomPassword()), t, row.id)
      n++
    }
  }
  if (n > 0) console.log(`ECLAT PLUS: invalidated ${n} plaintext password(s).`)
}

export function seedIfEmpty() {
  const accessCount = db.prepare('SELECT COUNT(*) AS c FROM role_access').get() as { c: number }
  const productCount = db.prepare('SELECT COUNT(*) AS c FROM products').get() as { c: number }
  const livreurCount = db.prepare('SELECT COUNT(*) AS c FROM livreurs').get() as { c: number }
  const metaSale = db.prepare('SELECT value FROM meta WHERE key = ?').get('sale_sequence') as
    | { value: string }
    | undefined

  const t = new Date().toISOString()
  const tx = db.transaction(() => {
    if (accessCount.c === 0) {
      const insertAccess = db.prepare('INSERT INTO role_access (role, route) VALUES (?, ?)')
      for (const [role, routes] of Object.entries(DEFAULT_ROUTES)) {
        for (const route of routes) insertAccess.run(role, route)
      }
    }

    if (livreurCount.c === 0) {
      const insertLivreur = db.prepare(`
        INSERT INTO livreurs (id, name, birth_date, residence, contact1, contact2, id_number, license_number,
          activity_start_date, emergency_contact_name, emergency_contact_phone, active, created_at, updated_at)
        VALUES (@id, @name, '', '', '', '', '', '', '', '', '', 1, @t, @t)
      `)
      const livreurNames = ['Jean Livreur', 'Livreur boutique', 'Yango', 'Gozem', 'Moto-taxi', 'Course privée']
      for (const name of livreurNames) {
        insertLivreur.run({
          id: name === 'Jean Livreur' ? DEMO_LIVREUR_ID : id('liv'),
          name,
          t,
        })
      }
    }

    if (productCount.c === 0) {
      const insertProduct = db.prepare(`
        INSERT INTO products (id, name, brand, category, sku, price, cost, quantity, low_stock_threshold, unit, created_at, updated_at)
        VALUES (@id, @name, @brand, @category, @sku, @price, @cost, @quantity, @low, @unit, @t, @t)
      `)
      const insertMov = db.prepare(`
        INSERT INTO movements (id, product_id, type, quantity, previous_quantity, new_quantity, note, created_at)
        VALUES (?, ?, 'entrée', ?, 0, ?, 'Stock initial', ?)
      `)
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
        insertProduct.run({ id: pid, ...p, t })
        insertMov.run(id('mov'), pid, p.quantity, p.quantity, t)
      }
    }

    if (!metaSale) {
      db.prepare('INSERT INTO meta (key, value) VALUES (?, ?)').run('sale_sequence', '1')
    }
  })
  tx()
  // No login accounts here — first Super Admin only via BOOTSTRAP_ADMIN_PASSWORD env (see bootstrap-admin.ts)
}
