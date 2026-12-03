/**
 * Migration catalogue (et users optionnels) depuis le prototype SQLite → PostgreSQL.
 *
 * Usage :
 *   pnpm tsx tooling/scripts/migrate-from-legacy.ts --sqlite legacy/data/eclat-plus.sqlite --dry-run
 *   pnpm tsx tooling/scripts/migrate-from-legacy.ts --sqlite legacy/data/eclat-plus.sqlite --only=catalog
 *   pnpm tsx tooling/scripts/migrate-from-legacy.ts --sqlite legacy/data/eclat-plus.sqlite --only=users
 *
 * Prérequis : DATABASE_URL pointant vers Postgres (après migrate + seed RBAC).
 * Idempotent : skip SKU / username déjà présents.
 *
 * Si le fichier SQLite est absent : affiche le guide (pas d’échec bloquant hors --strict).
 */

import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { PrismaClient, StockMovementType } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

type Args = {
  sqlite?: string;
  dryRun: boolean;
  only: 'all' | 'catalog' | 'users';
  strict: boolean;
};

function parseArgs(argv: string[]): Args {
  const out: Args = { dryRun: false, only: 'all', strict: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') out.dryRun = true;
    else if (a === '--strict') out.strict = true;
    else if (a === '--sqlite') out.sqlite = argv[++i];
    else if (a?.startsWith('--sqlite=')) out.sqlite = a.slice('--sqlite='.length);
    else if (a === '--only') out.only = argv[++i] as Args['only'];
    else if (a?.startsWith('--only='))
      out.only = a.slice('--only='.length) as Args['only'];
  }
  return out;
}

function slugify(name: string) {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);
}

const ROLE_MAP: Record<string, string> = {
  superadmin: 'SUPER_ADMIN',
  admin: 'ADMIN',
  vendeur: 'SALES_AGENT',
  magasinier: 'STOCK_MANAGER',
  livreur: 'DELIVERY',
  gerant: 'MANAGER',
  comptable: 'ACCOUNTANT',
};

async function openSqlite(file: string) {
  try {
    // Node 22+ built-in
    const { DatabaseSync } = await import('node:sqlite');
    return {
      kind: 'node' as const,
      db: new DatabaseSync(file),
      all<T>(sql: string): T[] {
        return this.db.prepare(sql).all() as T[];
      },
      close() {
        this.db.close();
      },
    };
  } catch {
    const require = createRequire(import.meta.url);
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const Database = require('better-sqlite3');
      const db = new Database(file, { readonly: true });
      return {
        kind: 'better' as const,
        db,
        all<T>(sql: string): T[] {
          return db.prepare(sql).all() as T[];
        },
        close() {
          db.close();
        },
      };
    } catch {
      throw new Error(
        'Impossible d’ouvrir SQLite (node:sqlite ou better-sqlite3 requis)',
      );
    }
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const sqlitePath =
    args.sqlite ||
    path.resolve(process.cwd(), 'legacy/data/eclat-plus.sqlite');

  console.log('ECLAT-PLUS — migrate-from-legacy');
  console.log(`SQLite : ${sqlitePath}`);
  console.log(`Mode   : ${args.dryRun ? 'dry-run' : 'écriture'} · only=${args.only}`);

  if (!fs.existsSync(sqlitePath)) {
    console.log(
      [
        '',
        'Aucun fichier SQLite legacy trouvé.',
        'Le seed Prisma (`pnpm db:seed`) couvre déjà le catalogue démo CI.',
        'Pour migrer une vraie base prototype :',
        '  1. Copier la DB sous legacy/data/eclat-plus.sqlite',
        '  2. Vérifier DATABASE_URL + migrations + seed RBAC',
        '  3. Relancer ce script (--dry-run puis sans)',
        'Voir tooling/scripts/migrate-from-legacy.md',
      ].join('\n'),
    );
    process.exit(args.strict ? 1 : 0);
  }

  if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL manquant');
    process.exit(1);
  }

  const sqlite = await openSqlite(sqlitePath);
  const prisma = new PrismaClient();

  const stats = {
    categories: 0,
    brands: 0,
    products: 0,
    skippedSku: 0,
    users: 0,
    skippedUsers: 0,
    movements: 0,
  };

  try {
    if (args.only === 'all' || args.only === 'catalog') {
      type LegacyProduct = {
        id: number | string;
        sku: string;
        name: string;
        category?: string | null;
        brand?: string | null;
        quantity?: number | null;
        price?: number | null;
        cost?: number | null;
        unit?: string | null;
        description?: string | null;
      };

      let products: LegacyProduct[] = [];
      try {
        products = sqlite.all<LegacyProduct>(
          'SELECT id, sku, name, category, brand, quantity, price, cost, unit, description FROM products',
        );
      } catch {
        products = sqlite.all<LegacyProduct>(
          'SELECT id, sku, name, category, brand, quantity, price FROM products',
        );
      }

      console.log(`Produits legacy lus : ${products.length}`);

      for (const p of products) {
        if (!p.sku) continue;
        const existing = await prisma.product.findUnique({
          where: { sku: p.sku },
        });
        if (existing) {
          stats.skippedSku += 1;
          continue;
        }

        let categoryId: string | null = null;
        let brandId: string | null = null;
        const catName = (p.category || '').trim();
        const brandName = (p.brand || '').trim();

        if (catName) {
          const slug = slugify(catName) || `cat-${Date.now()}`;
          const cat = await prisma.category.upsert({
            where: { name: catName },
            create: { name: catName, slug },
            update: {},
          });
          categoryId = cat.id;
          stats.categories += 1;
        }
        if (brandName) {
          const brand = await prisma.brand.upsert({
            where: { name: brandName },
            create: { name: brandName },
            update: {},
          });
          brandId = brand.id;
          stats.brands += 1;
        }

        const qty = Math.max(0, Number(p.quantity ?? 0));
        const salePrice = Math.max(0, Math.round(Number(p.price ?? 0)));
        const costPrice = Math.max(0, Math.round(Number(p.cost ?? 0)));

        if (args.dryRun) {
          console.log(`[dry-run] produit ${p.sku} qty=${qty}`);
          stats.products += 1;
          continue;
        }

        const product = await prisma.product.create({
          data: {
            sku: p.sku,
            name: p.name || p.sku,
            description: p.description || null,
            unit: p.unit || 'unité',
            salePrice,
            costPrice,
            quantityOnHand: qty,
            quantityReserved: 0,
            lowStockThreshold: 3,
            categoryId,
            brandId,
          },
        });
        stats.products += 1;

        if (qty > 0) {
          await prisma.stockMovement.create({
            data: {
              productId: product.id,
              type: StockMovementType.IN,
              quantity: qty,
              previousOnHand: 0,
              newOnHand: qty,
              note: 'import legacy',
            },
          });
          stats.movements += 1;
        }
      }
    }

    if (args.only === 'all' || args.only === 'users') {
      type LegacyUser = {
        id: number | string;
        name?: string | null;
        username: string;
        password?: string | null;
        role?: string | null;
        email?: string | null;
        phone?: string | null;
      };

      let users: LegacyUser[] = [];
      try {
        users = sqlite.all<LegacyUser>(
          'SELECT id, name, username, password, role, email, phone FROM users',
        );
      } catch {
        console.log('Table users absente ou schéma différent — skip users');
      }

      for (const u of users) {
        const username = (u.username || '').trim().toLowerCase();
        if (!username) continue;
        const exists = await prisma.user.findUnique({ where: { username } });
        if (exists) {
          stats.skippedUsers += 1;
          continue;
        }
        const roleCode =
          ROLE_MAP[(u.role || '').toLowerCase()] || 'SALES_AGENT';
        const role = await prisma.role.findUnique({ where: { code: roleCode } });
        if (!role) {
          console.warn(`Rôle ${roleCode} introuvable — skip ${username}`);
          continue;
        }
        if (args.dryRun) {
          console.log(`[dry-run] user ${username} → ${roleCode}`);
          stats.users += 1;
          continue;
        }
        const passwordHash = await bcrypt.hash(
          u.password && u.password.length >= 4 ? u.password : 'ChangeMe123',
          10,
        );
        await prisma.user.create({
          data: {
            name: u.name || username,
            username,
            email: u.email || null,
            phone: u.phone || null,
            passwordHash,
            roles: { create: [{ roleId: role.id }] },
          },
        });
        stats.users += 1;
      }
    }

    console.log('Stats :', stats);
    console.log(args.dryRun ? 'Dry-run terminé.' : 'Migration terminée.');
  } finally {
    sqlite.close();
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
