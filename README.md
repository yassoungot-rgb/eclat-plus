# ECLAT-PLUS

Logiciel de gestion pour boutique physique de cosmétiques (Côte d’Ivoire).  
**Pas d’e-commerce.** Marque UI : **ECLAT-PLUS**.

Stack : **pnpm + Turborepo** · NestJS (`apps/api`) · Next.js App Router (`apps/web`) · Expo (`apps/mobile`) · PostgreSQL + Prisma · package partagé (`packages/shared`).

Le prototype Vite/Express/SQLite/Capacitor est conservé sous [`legacy/`](./legacy/) pour la migration de données.

## Prérequis

- Node.js **20+**
- [pnpm](https://pnpm.io/) **9+** (le repo pinne `packageManager`)
- Docker + Docker Compose **ou** PostgreSQL 16 local
- Git

## Installation locale

```bash
# 1. Cloner et entrer dans le dépôt
git clone https://github.com/yassoungot-rgb/eclat-plus.git
cd eclat-plus

# 2. Variables d’environnement
cp .env.example .env
# Adapter JWT_SECRET et éventuellement DATABASE_URL / SEED_*

# 3. Dépendances
pnpm install

# 4. Base de données
docker compose up -d postgres
# (optionnel) docker compose --profile redis up -d

# 5. Migrations + seed
pnpm --filter @eclat-plus/api exec prisma migrate deploy --schema=../../prisma/schema.prisma
pnpm --filter @eclat-plus/api exec prisma db seed --schema=../../prisma/schema.prisma

# 6. Générer le client Prisma + builder le package partagé
pnpm --filter @eclat-plus/shared build
pnpm --filter @eclat-plus/api exec prisma generate --schema=../../prisma/schema.prisma

# 7. Développement
pnpm dev
```

Services :

| Service | URL |
|---------|-----|
| Web | http://localhost:3000 |
| Mobile Expo | `pnpm --filter @eclat-plus/mobile start` (Expo Go) |
| API | http://localhost:3001/api/v1 |
| Swagger | http://localhost:3001/api/docs |
| Health | http://localhost:3001/api/v1/health |

## Compte seed (développement)

Documenté uniquement dans [`.env.example`](./.env.example) (jamais de secrets commités dans `.env`) :

| Variable | Défaut exemple | Rôle |
|----------|----------------|------|
| `SEED_SUPERADMIN_USERNAME` / `PASSWORD` | `superadmin` / `super123` | SUPER_ADMIN |
| `SEED_STOCK_USERNAME` / `PASSWORD` | `stock` / `stock123` | STOCK_MANAGER |
| `SEED_DELIVERY_USERNAME` / `PASSWORD` | `livreur` / `livreur123` | DELIVERY (espace courses web) |
| `SEED_DELIVERY2_*` | `livreur2` / `livreur123` | 2ᵉ livreur démo |
| `SEED_SALES_USERNAME` / `PASSWORD` | `vendeur` / `vendeur123` | SALES_AGENT (clients / commandes) |
| `SEED_MANAGER_*` | `gerant` / `gerant123` | MANAGER |
| `SEED_ACCOUNTANT_*` | `comptable` / `comptable123` | ACCOUNTANT (confirm. reversements) |

Une caisse « Caisse principale » + catalogue CI + clients / commandes / livraisons démo Phase 5 sont créés au seed.

## Phase 3 — Catalogue & stocks

### Endpoints API (`/api/v1`)

| Méthode | Chemin | Rôles lecture / écriture |
|---------|--------|-------------------------|
| CRUD | `/categories` | lecture : Admin, Gérant, Stock, Agent · écriture : Admin, Gérant, Stock (+ Super Admin) |
| CRUD | `/brands` | idem |
| CRUD | `/products` | idem (DELETE = désactivation) |
| GET | `/stock/movements` | lecture stock |
| POST | `/stock/movements` | **SUPER_ADMIN / ADMIN / STOCK_MANAGER** — types `IN`, `OUT`, `ADJUSTMENT`, `DAMAGED`, `EXPIRED` |
| GET | `/stock/alerts` | ruptures + sous seuil |

Règles : pas de stock négatif ; `quantityAvailable = onHand − reserved` ; mouvements en transaction Prisma ; `DAMAGED`/`EXPIRED` → `OUT` + motif (enums Prisma inchangés).

### Pages web branchées

`/products`, `/products/new`, `/products/[id]`, `/categories`, `/brands`, `/stock/movements`, `/stock/alerts` (+ nav depuis `/home`). Aucun autre module métier dans la nav.

### Tests

```bash
pnpm --filter @eclat-plus/api test
```

Couvre : création produit, entrée stock, sortie refusée si insuffisant, alerte sous seuil, 403 livreur.

## Scripts utiles

| Commande | Effet |
|----------|--------|
| `pnpm dev` | API Nest + web Next en parallèle (Turbo) |
| `pnpm build` | Build monorepo |
| `pnpm test` | Tests API (auth + stock + commandes + livraisons + finances + rapports) |
| `pnpm db:migrate:dev` | Migration interactive |
| `pnpm db:seed` | Rejouer le seed |

## Structure

```text
apps/api          NestJS — auth JWT, catalogue, stocks, clients, fournisseurs, achats, commandes, livraisons, finances, rapports, Swagger
apps/web          Next.js — login + catalogue / stocks / clients / fournisseurs / achats / commandes / livraisons / finances / rapports
apps/mobile       Expo — livreur + modules lecture selon rôles (Phase 8)
packages/shared   Enums / helpers FCFA / stock / commandes / achats / livraisons / finances
prisma/           Schéma, migrations, seed
legacy/           Ancien prototype (source migration)
tooling/scripts/  Plan migration SQLite → Postgres
docs/             Notes techniques repo
```

## Phase 8 — Mobile Expo

Voir [`apps/mobile/README.md`](./apps/mobile/README.md) : Expo Go, `EXPO_PUBLIC_API_URL`, écrans par rôle, typecheck.

## Migration depuis le prototype

Voir [`tooling/scripts/migrate-from-legacy.md`](./tooling/scripts/migrate-from-legacy.md).

## Décisions métier V1 (rappel)

- CA = commandes **payées / livrées** seulement  
- Une caisse / un magasin  
- Acomptes : **tout-ou-rien**  
- Reversement livreur : déclaration livreur + confirmation Gérant/Comptable/Admin  
- Rôles : SUPER_ADMIN, ADMIN, MANAGER, SALES_AGENT, STOCK_MANAGER, DELIVERY, ACCOUNTANT  

## Phase 4 — Clients & commandes

- API : `/customers`, `/orders` (+ `transition` / `cancel`)
- Confirmation → réserve stock ; annulation → libère ; refus si disponible insuffisant
- N° reçu `ECLAT-######` ; paiement V1 `UNPAID` | `PAID`
- UI : `/customers`, `/orders` (+ création / détail)
- Détails : Project store `docs/phase4-runbook.md`

## Phase 5 — Livraisons & livreurs

- API : `/deliveries` (affectation multi-commandes, transitions, collectes, reversements, rapport journalier) + `/courier` (missions smartphone)
- Livrée → consomme réservation (`OUT`) ; échec + retour boutique → `RELEASE` / `RETURN` ; anti double sortie
- UI : `/deliveries`, `/deliveries/[id]`, `/courier`, `/courier/[id]`
- Détails : Project store `docs/phase5-runbook.md`

## Hors scope Phase 5

App Expo (Phase 8), clôture journalière complète (Phase 6), exports PDF/Excel, multi-caisses.

## Phase 6 — Finances & bilan

- API : `/dashboard`, `/finance/*` (paiements, dépenses, caisse A–E, clôtures)
- UI : `/dashboard`, `/finance`, `/finance/payments`, `/finance/expenses`, `/finance/closings`
- Détails : Project store `docs/phase6-runbook.md`

## Phase 7 — Rapports & exports

- API : `/reports`, `/reports/meta`, `/reports/export` (PDF `pdf-lib` + Excel `exceljs`)
- Types : bilan, ventes, encaissements, dépenses, bénéfices, stocks, top produits, commandes, livraisons, par livreur, impayés
- UI : `/reports` (sélecteur + période + téléchargements réels)
- RBAC : Super Admin / Admin / Gérant / Comptable
- Détails : Project store `docs/phase7-runbook.md`

## Hors scope Phase 7

Déploiement prod, migration legacy complète, multi-caisses.

## Phase 8 — Application mobile Expo

- App : `apps/mobile` (Expo Router + SecureStore JWT)
- Livreur : missions `/courier` (statut, encaissement CI, reversement)
- Autres rôles : modules lecture branchés API selon permissions (pas de placeholders)
- Config : `EXPO_PUBLIC_API_URL` · README : `apps/mobile/README.md`

## Fournisseurs & achats

- API : `/suppliers`, `/purchases` (+ `/order`, `/receive`, `/cancel`, `/payments`, `/debts`)
- Réception → `StockMovement.IN` transactionnel lié à l’achat ; dette `amountDue = totalCost − amountPaid`
- Lien optionnel dépense (`Expense.purchaseId` / `recordExpense`) sans double sortie caisse
- UI : `/suppliers`, `/purchases` (+ création / détail)
- RBAC : Admin / Gérant / Stock Manager (écriture) · Comptable (lecture + paiement)
- Détails : Project store `docs/suppliers-purchases-runbook.md`
