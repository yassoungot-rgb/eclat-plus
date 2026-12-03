import { randomBytes } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { db } from './db.js'
import { hashPassword, randomPassword } from './passwords.js'

const DEMO_LIVREUR_ID = 'liv_jean'
const __dirname = path.dirname(fileURLToPath(import.meta.url))
const credentialsPath = path.resolve(__dirname, '../../data/seed-credentials.txt')

function id(prefix: string) {
  return `${prefix}_${randomBytes(4).toString('hex')}`
}

const DEFAULT_ROUTES: Record<string, string[]> = {
  superadmin: ['/', '/stock', '/ventes', '/livraisons', '/livreurs', '/rapports', '/utilisateurs'],
  admin: ['/', '/stock', '/ventes', '/livraisons', '/livreurs', '/rapports', '/utilisateurs'],
  vendeur: ['/', '/stock', '/ventes', '/livraisons', '/rapports'],
  magasinier: ['/', '/stock'],
  livreur: ['/', '/livraisons'],
}

export function seedIfEmpty() {
  const row = db.prepare('SELECT COUNT(*) AS c FROM users').get() as { c: number }
  if (row.c > 0) return

  const t = new Date().toISOString()

  const insertUser = db.prepare(`
    INSERT INTO users (id, name, username, password, role, livreur_id, active, created_at, updated_at)
    VALUES (@id, @name, @username, @password, @role, @livreur_id, 1, @t, @t)
  `)

  const seedUsers = [
    { id: 'usr_super', name: 'Super Admin ECLAT', username: 'superadmin', role: 'superadmin', livreur_id: null as string | null },
    { id: 'usr_admin', name: 'Yassoungo', username: 'admin', role: 'admin', livreur_id: null },
    { id: 'usr_vendeur', name: 'Awa Vendeur', username: 'vendeur', role: 'vendeur', livreur_id: null },
    { id: 'usr_magasin', name: 'Koffi Stock', username: 'stock', role: 'magasinier', livreur_id: null },
    { id: 'usr_livreur', name: 'Jean Livreur', username: 'livreur', role: 'livreur', livreur_id: DEMO_LIVREUR_ID },
  ]

  const plainPasswords: { username: string; password: string; role: string }[] = []
  const users = seedUsers.map((u) => {
    const password = randomPassword()
    plainPasswords.push({ username: u.username, password, role: u.role })
    return { ...u, password: hashPassword(password) }
  })

  const insertAccess = db.prepare('INSERT INTO role_access (role, route) VALUES (?, ?)')
  const insertLivreur = db.prepare(`
    INSERT INTO livreurs (id, name, birth_date, residence, contact1, contact2, id_number, license_number,
      activity_start_date, emergency_contact_name, emergency_contact_phone, active, created_at, updated_at)
    VALUES (@id, @name, '', '', '', '', '', '', '', '', '', 1, @t, @t)
  `)

  const livreurNames = ['Jean Livreur', 'Livreur boutique', 'Yango', 'Gozem', 'Moto-taxi', 'Course privée']

  const insertProduct = db.prepare(`
    INSERT INTO products (id, name, brand, category, sku, price, cost, quantity, low_stock_threshold, unit, created_at, updated_at)
    VALUES (@id, @name, @brand, @category, @sku, @price, @cost, @quantity, @low, @unit, @t, @t)
  `)

  const insertMov = db.prepare(`
    INSERT INTO movements (id, product_id, type, quantity, previous_quantity, new_quantity, note, created_at)
    VALUES (?, ?, 'entrée', ?, 0, ?, 'Stock initial', ?)
  `)

  const tx = db.transaction(() => {
    for (const u of users) insertUser.run({ ...u, t })
    for (const [role, routes] of Object.entries(DEFAULT_ROUTES)) {
      for (const route of routes) insertAccess.run(role, route)
    }
    for (const name of livreurNames) {
      insertLivreur.run({
        id: name === 'Jean Livreur' ? DEMO_LIVREUR_ID : id('liv'),
        name,
        t,
      })
    }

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

    db.prepare('INSERT INTO meta (key, value) VALUES (?, ?)').run('sale_sequence', '1')
  })

  tx()

  const lines = [
    '# Generated on first empty DB seed — do not commit. Local/dev only.',
    `# ${new Date().toISOString()}`,
    ...plainPasswords.map((p) => `${p.username}\t${p.password}\t${p.role}`),
    '',
  ]
  fs.mkdirSync(path.dirname(credentialsPath), { recursive: true })
  fs.writeFileSync(credentialsPath, lines.join('\n'), { mode: 0o600 })
  console.log(`ECLAT PLUS: comptes initiaux créés. Identifiants (local) → ${credentialsPath}`)
}
