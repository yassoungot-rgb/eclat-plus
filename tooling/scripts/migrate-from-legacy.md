# Plan de migration des données (prototype → ECLAT-PLUS)

Source : `legacy/` (Express + SQLite `legacy/data/eclat-plus.sqlite`).  
Cible : PostgreSQL via Prisma (`prisma/schema.prisma`).

## Principe

1. Phase 2 pose le schéma + seed (rôles, permissions, Super Admin, une caisse).
2. Un script idempotent (Phase 3+) lit SQLite et écrit Postgres **sans écraser** le seed RBAC.
3. Ne pas lancer l’API legacy en parallèle sur les mêmes ports.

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
