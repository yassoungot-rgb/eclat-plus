# Plan de migration des données (prototype → ECLAT-PLUS)

Source : `legacy/` (Express + SQLite `legacy/data/eclat-plus.sqlite`).  
Cible : PostgreSQL via Prisma (`prisma/schema.prisma`).

## Principe

1. Appliquer migrations + **seed RBAC** (`pnpm db:migrate` puis `pnpm db:seed`).
2. Le seed crée déjà un catalogue cosmétiques CI (SKU legacy repris) — suffisant pour démo.
3. Le script `migrate-from-legacy.ts` importe **idempotemment** le surplus SQLite (skip SKU / username existants).
4. Ne pas lancer l’API legacy en parallèle sur les mêmes ports.

## Quand exécuter

| Situation | Action |
|-----------|--------|
| Pas de fichier SQLite | Rien à faire — le script affiche ce guide et quitte 0 |
| Démo boutique | `pnpm db:seed` suffit |
| Reprise d’une DB prototype remplie | Copier sous `legacy/data/eclat-plus.sqlite` puis lancer le script |

## Commandes

```bash
# Prérequis
cp .env.example .env   # DATABASE_URL + JWT_SECRET
docker compose up -d postgres
pnpm install
pnpm db:migrate && pnpm db:seed

# Dry-run (aucune écriture)
pnpm tsx tooling/scripts/migrate-from-legacy.ts \
  --sqlite legacy/data/eclat-plus.sqlite --dry-run

# Catalogue uniquement
pnpm tsx tooling/scripts/migrate-from-legacy.ts \
  --sqlite legacy/data/eclat-plus.sqlite --only=catalog

# Users (re-hash si mot de passe clair legacy ; sinon ChangeMe123)
pnpm tsx tooling/scripts/migrate-from-legacy.ts \
  --sqlite legacy/data/eclat-plus.sqlite --only=users
```

## Mapping

| Legacy (SQLite) | Prisma | Notes |
|-----------------|--------|-------|
| `products.category` | `Category` upsert | slug dérivé |
| `products.brand` | `Brand` upsert | |
| `products.quantity` | `quantityOnHand` + `StockMovement.IN` | note « import legacy » |
| `users.role` | `User` + `UserRole` | `superadmin`→`SUPER_ADMIN`, `vendeur`→`SALES_AGENT`, … |
| sessions token | — | Non migré (JWT Nest) |

## Ordre d’import

1. Categories / Brands / Products (+ mouvements IN)  
2. Users (hors comptes déjà seedés)  
3. (Manuel / futur) Customers, Orders, Deliveries si schéma legacy compatible  

## Hors scope script actuel

Paiements CI détaillés, clôtures, réservations : reconstruire via les règles métier si données incomplètes.
