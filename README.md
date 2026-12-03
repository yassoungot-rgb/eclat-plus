# ECLAT-PLUS

Logiciel de gestion pour boutique physique de cosmétiques (Côte d’Ivoire).  
**Pas d’e-commerce.** Marque UI : **ECLAT-PLUS**.

Stack : **pnpm + Turborepo** · NestJS (`apps/api`) · Next.js App Router (`apps/web`) · Expo (`apps/mobile`) · PostgreSQL + Prisma · package partagé (`packages/shared`).

## Documentation (index)

| Document | Contenu |
|----------|---------|
| [`INSTALLATION.md`](./INSTALLATION.md) | Installation locale (FR) |
| [`DEPLOYMENT.md`](./DEPLOYMENT.md) | Déploiement VPS / Docker / CI (FR) |
| [`.env.example`](./.env.example) | Variables d’environnement (secrets hors repo) |
| [`tooling/scripts/migrate-from-legacy.md`](./tooling/scripts/migrate-from-legacy.md) | Migration prototype SQLite |
| [`docs/schema-phase2-diffs.md`](./docs/schema-phase2-diffs.md) | Notes schéma |
| Project store runbooks | Phases 2→8, fournisseurs/achats, phase finale |

Démarrage rapide : voir **INSTALLATION.md**. Déploiement : **DEPLOYMENT.md**.

## Prérequis

- Node.js **20+**
- [pnpm](https://pnpm.io/) **9+**
- Docker + Docker Compose **ou** PostgreSQL 16
- Git

## Installation locale (résumé)

```bash
cp .env.example .env
pnpm install
docker compose up -d postgres
pnpm db:migrate && pnpm db:seed
pnpm --filter @eclat-plus/shared build
pnpm db:generate
pnpm dev
```

| Service | URL |
|---------|-----|
| Web | http://localhost:3000 |
| API | http://localhost:3001/api/v1 |
| Swagger | http://localhost:3001/api/docs |
| Health | http://localhost:3001/api/v1/health |

Comptes seed : uniquement dans [`.env.example`](./.env.example).

## Structure

```text
apps/api          NestJS — auth JWT, RBAC, métier, audit, users, Swagger
apps/web          Next.js — back-office (charte rose poudré / beige / doré)
apps/mobile       Expo — livreur + modules lecture
packages/shared   Enums / helpers FCFA
prisma/           Schéma, migrations, seed
legacy/           Prototype (source migration)
tooling/scripts/  Migration SQLite → Postgres
docs/             Notes techniques repo
INSTALLATION.md   Guide install FR
DEPLOYMENT.md     Guide déploiement FR
```

## Sécurité & audit (Phase 9–10)

- Validation DTO stricte (`whitelist` + `forbidNonWhitelisted`)
- Rate-limit global + login (8/min) · headers `helmet`
- JWT access pur (`JWT_EXPIRES_IN`, défaut 8h) — pas de refresh ; révocation = `isActive=false`
- Audit : `LOGIN` / `LOGIN_FAIL`, stocks, clôtures, reversements, annulations, users…
- UI `/audit` (Admin / Super Admin) · API `/audit`
- UI `/users` — créer / désactiver / rôles (Admin / Super Admin)

## Tests

```bash
pnpm --filter @eclat-plus/api test
```

Inclut le parcours **ouverture caisse → vente → livraison → reversement → clôture** (`journey.spec.ts`).

## Décisions métier V1

- CA = commandes **payées / livrées** seulement  
- Une caisse / un magasin  
- Acomptes : **tout-ou-rien**  
- Reversement livreur : déclaration + confirmation Gérant/Comptable/Admin  
- Rôles : SUPER_ADMIN, ADMIN, MANAGER, SALES_AGENT, STOCK_MANAGER, DELIVERY, ACCOUNTANT  

## Modules livrés

| Domaine | API | UI |
|---------|-----|----|
| Catalogue / stocks | `/categories` `/brands` `/products` `/stock/*` | `/products` `/stock/*` |
| Clients / commandes | `/customers` `/orders` | `/customers` `/orders` |
| Livraisons | `/deliveries` `/courier` | `/deliveries` `/courier` |
| Finances | `/finance/*` `/dashboard` | `/finance/*` `/dashboard` |
| Rapports | `/reports` | `/reports` |
| Fournisseurs / achats | `/suppliers` `/purchases` | `/suppliers` `/purchases` |
| Users / audit | `/users` `/audit` | `/users` `/audit` |
| Mobile | même API | `apps/mobile` |

## Migration legacy

```bash
pnpm migrate:legacy -- --sqlite legacy/data/eclat-plus.sqlite --dry-run
```

Sans fichier SQLite : le seed démo suffit.
