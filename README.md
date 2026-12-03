# ECLAT-PLUS

Logiciel de gestion pour boutique physique de cosmétiques (Côte d’Ivoire).  
**Pas d’e-commerce.** Marque UI : **ECLAT-PLUS**.

Stack cible (Phase 2) : **pnpm + Turborepo** · NestJS (`apps/api`) · Next.js App Router (`apps/web`) · PostgreSQL + Prisma · package partagé (`packages/shared`).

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
| API | http://localhost:3001/api/v1 |
| Swagger | http://localhost:3001/api/docs |
| Health | http://localhost:3001/api/v1/health |

## Compte seed (développement)

Documenté uniquement dans [`.env.example`](./.env.example) (jamais de secrets commités dans `.env`) :

| Variable | Défaut exemple |
|----------|----------------|
| `SEED_SUPERADMIN_USERNAME` | `superadmin` |
| `SEED_SUPERADMIN_PASSWORD` | `super123` |

Rôle : **SUPER_ADMIN**. Une caisse « Caisse principale » est créée au seed.

## Scripts utiles

| Commande | Effet |
|----------|--------|
| `pnpm dev` | API Nest + web Next en parallèle (Turbo) |
| `pnpm build` | Build monorepo |
| `pnpm test` | Tests (auth API) |
| `pnpm db:migrate:dev` | Migration interactive |
| `pnpm db:seed` | Rejouer le seed |

## Structure

```text
apps/api          NestJS — auth JWT, Swagger, health
apps/web          Next.js — login réel + écran connecté
packages/shared   Enums / helpers FCFA / types auth
prisma/           Schéma, migrations, seed
legacy/           Ancien prototype (source migration)
tooling/scripts/  Plan migration SQLite → Postgres
docs/             Notes techniques repo
```

## Migration depuis le prototype

Voir [`tooling/scripts/migrate-from-legacy.md`](./tooling/scripts/migrate-from-legacy.md).

## Décisions métier V1 (rappel)

- CA = commandes **payées / livrées** seulement  
- Une caisse / un magasin  
- Acomptes : **tout-ou-rien**  
- Rôles : SUPER_ADMIN, ADMIN, MANAGER, SALES_AGENT, STOCK_MANAGER, DELIVERY, ACCOUNTANT  

## Hors scope Phase 2

Modules métier (commandes, livraisons, stocks, finances UI), mobile Expo, boutons de navigation fictifs.
