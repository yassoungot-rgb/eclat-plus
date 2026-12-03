import Database from 'better-sqlite3'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

/** Runtime data lives under server/.runtime (never under dist/ or a web-served folder). */
export const runtimeDir = process.env.ECLAT_DATA_DIR
  ? path.resolve(process.env.ECLAT_DATA_DIR)
  : path.resolve(__dirname, '../.runtime')

const dbPath = process.env.SQLITE_PATH || path.join(runtimeDir, 'eclat-plus.sqlite')

fs.mkdirSync(path.dirname(dbPath), { recursive: true })

export const db = new Database(dbPath)
db.pragma('journal_mode = WAL')
db.pragma('foreign_keys = ON')

export function migrate() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      username TEXT NOT NULL UNIQUE,
      password TEXT NOT NULL,
      role TEXT NOT NULL,
      livreur_id TEXT,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS role_access (
      role TEXT NOT NULL,
      route TEXT NOT NULL,
      PRIMARY KEY (role, route)
    );

    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      brand TEXT NOT NULL,
      category TEXT NOT NULL,
      sku TEXT NOT NULL,
      price REAL NOT NULL,
      cost REAL NOT NULL,
      quantity INTEGER NOT NULL,
      low_stock_threshold INTEGER NOT NULL,
      unit TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS livreurs (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      birth_date TEXT NOT NULL DEFAULT '',
      residence TEXT NOT NULL DEFAULT '',
      contact1 TEXT NOT NULL DEFAULT '',
      contact2 TEXT NOT NULL DEFAULT '',
      id_number TEXT NOT NULL DEFAULT '',
      license_number TEXT NOT NULL DEFAULT '',
      id_photo_recto TEXT,
      id_photo_verso TEXT,
      license_photo_recto TEXT,
      license_photo_verso TEXT,
      activity_start_date TEXT NOT NULL DEFAULT '',
      emergency_contact_name TEXT NOT NULL DEFAULT '',
      emergency_contact_phone TEXT NOT NULL DEFAULT '',
      note TEXT,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sales (
      id TEXT PRIMARY KEY,
      items_json TEXT NOT NULL,
      subtotal REAL NOT NULL,
      reduction REAL NOT NULL DEFAULT 0,
      delivery_fee REAL NOT NULL DEFAULT 0,
      total REAL NOT NULL,
      payment_method TEXT NOT NULL,
      status TEXT NOT NULL,
      with_delivery INTEGER NOT NULL DEFAULT 0,
      customer_name TEXT,
      note TEXT,
      seller_id TEXT,
      seller_name TEXT,
      created_at TEXT NOT NULL,
      paid_at TEXT,
      paid_by_id TEXT,
      paid_by_name TEXT,
      cancelled_at TEXT,
      cancelled_by_id TEXT,
      cancelled_by_name TEXT
    );

    CREATE TABLE IF NOT EXISTS deliveries (
      id TEXT PRIMARY KEY,
      customer_name TEXT NOT NULL,
      customer_phone TEXT NOT NULL,
      address TEXT NOT NULL,
      city TEXT NOT NULL,
      items_json TEXT NOT NULL,
      delivery_fee REAL NOT NULL DEFAULT 0,
      total REAL NOT NULL,
      status TEXT NOT NULL,
      tracking_code TEXT NOT NULL UNIQUE,
      carrier_id TEXT,
      carrier TEXT,
      sale_id TEXT,
      note TEXT,
      payment_confirmed_at TEXT,
      payment_confirmed_by_id TEXT,
      payment_confirmed_by_name TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      delivered_at TEXT
    );

    CREATE TABLE IF NOT EXISTS movements (
      id TEXT PRIMARY KEY,
      product_id TEXT NOT NULL,
      type TEXT NOT NULL,
      quantity INTEGER NOT NULL,
      previous_quantity INTEGER NOT NULL,
      new_quantity INTEGER NOT NULL,
      note TEXT,
      related_sale_id TEXT,
      related_delivery_id TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL
    );
  `)
}
