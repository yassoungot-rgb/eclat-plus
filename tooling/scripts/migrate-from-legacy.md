# Plan de migration des données (prototype → ECLAT-PLUS)

Source : `legacy/` (Express + SQLite `legacy/data/eclat-plus.sqlite`).  
Cible : PostgreSQL via Prisma (`prisma/schema.prisma`).

## Principe

1. Phase 2 pose le schéma + seed (rôles, permissions, Super Admin, une caisse).
2. **Phase 3** : le seed Prisma crée déjà un catalogue cosmétiques CI réaliste (catégories, marques, produits, mouvements IN initiaux) — suffisant pour démo boutique.
3. Un script idempotent (Phase 3+) lit SQLite et écrit Postgres **sans écraser** le seed RBAC ni les SKU déjà présents.
4. Ne pas lancer l’API legacy en parallèle sur les mêmes ports.

## Import legacy catalogue (optionnel)

Les produits démo legacy (`legacy/server/src/seed.ts`) sont **déjà repris** dans `prisma/seed.ts` (mêmes SKU : `SOI-VC-30`, `COR-KAR-200`, …).

Pour importer d’autres lignes depuis SQLite quand le fichier existe :

```bash
# Script prévu (idempotent, skip SKU existants)
pnpm tsx tooling/scripts/migrate-from-legacy.ts --sqlite legacy/data/eclat-plus.sqlite --dry-run
pnpm tsx tooling/scripts/migrate-from-legacy.ts --sqlite legacy/data/eclat-plus.sqlite --only=catalog
```

Mapping catalogue :

| Legacy | Prisma |
|--------|--------|
| `products.category` (string) | `Category` (upsert name/slug) + `Product.categoryId` |
| `products.brand` (string) | `Brand` (upsert name) + `Product.brandId` |
| `products.quantity` | `quantityOnHand` + mouvement `IN` « import legacy » si stock > 0 |
| `movements` | `StockMovement` (types `entrée`→`IN`, `sortie`→`OUT`, …) |

Le script TypeScript complet reste à finaliser si une base SQLite legacy remplie doit être reprise en prod ; le seed Phase 3 couvre le besoin démo.

## Mapping tables (indicatif)

| Legacy (SQLite) | Cible Prisma | Notes |
|-----------------|--------------|-------|
| `users` | `User` + `UserRole` | Re-hasher si besoin ; mapper `superadmin`→`SUPER_ADMIN`, `admin`→`ADMIN`, `vendeur`→`SALES_AGENT`, `magasinier`→`STOCK_MANAGER`, `livreur`→`DELIVERY` |
| `products` | `Product` (+ `Category`/`Brand` si présents) | Prix → Int FCFA ; stock → `quantityOnHand` |
| `sales` / items JSON | `Order` + `OrderItem` | Sources à déduire ; numéros `ECLAT-######` à conserver si uniques |
| `deliveries` | `Delivery` + `DeliveryAssignment` | Statuts à normaliser vers `OrderStatus` |
| `stock_movements` | `StockMovement` | Types à mapper (`IN`/`OUT`/…) |
| sessions token | — | Non migré ; JWT NestJS |

## Script prévu

`tooling/scripts/migrate-from-legacy.ts` (à implémenter quand le catalogue/commandes existent) :

```bash
# Prérequis : DATABASE_URL + chemin SQLite
pnpm tsx tooling/scripts/migrate-from-legacy.ts --sqlite legacy/data/eclat-plus.sqlite --dry-run
pnpm tsx tooling/scripts/migrate-from-legacy.ts --sqlite legacy/data/eclat-plus.sqlite
```

## Ordre d’import

1. Categories / Brands  
2. Products  
3. Users (hors Super Admin déjà seedé — skip si username existe)  
4. Customers (si absents, créer depuis ventes)  
5. Orders + OrderItems  
6. Deliveries + assignments  
7. Stock movements (rejouer ou snapshot onHand)  
8. Vérifier totaux vs SQLite (comptages + sommes FCFA)

## Hors scope immédiat

Paiements CI détaillés, clôtures, réservations : reconstruire depuis les règles métier si données incomplètes.
