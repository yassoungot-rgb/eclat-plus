# Installation locale — ECLAT-PLUS

Guide en français pour démarrer le monorepo sur une machine de développement.

## Prérequis

- **Node.js 20+** (22 LTS recommandé)
- **pnpm 9+** (le dépôt pinne `packageManager` dans `package.json`)
- **Docker + Docker Compose** *ou* PostgreSQL 16 local
- Git

## Étapes

```bash
git clone https://github.com/yassoungot-rgb/eclat-plus.git
cd eclat-plus

# Variables d’environnement (secrets hors Git)
cp .env.example .env
# Obligatoire en prod-like : changer JWT_SECRET (≥ 32 caractères aléatoires)
# Adapter DATABASE_URL / CORS_ORIGIN / SEED_* si besoin

pnpm install

# Base
docker compose up -d postgres

# Schéma + données de démo (rôles, caisse, catalogue CI, comptes)
pnpm db:migrate
pnpm db:seed

# Package partagé + client Prisma
pnpm --filter @eclat-plus/shared build
pnpm db:generate

# API + web
pnpm dev
```

## URLs

| Service | URL |
|---------|-----|
| Web | http://localhost:3000 |
| API | http://localhost:3001/api/v1 |
| Swagger | http://localhost:3001/api/docs |
| Health | http://localhost:3001/api/v1/health |
| Mobile Expo | `pnpm --filter @eclat-plus/mobile start` |

## Comptes seed (développement uniquement)

Documentés dans [`.env.example`](./.env.example) — **jamais** committer un vrai `.env`.

| Identifiant | Mot de passe (exemple) | Rôle | Mode page de garde |
|-------------|------------------------|------|--------------------|
| `Yass2` | `Yass@76660845` | SUPER_ADMIN | Super Admin |
| `admin` | `admin123` | ADMIN | Admin |
| `gerant` | `gerant123` | MANAGER | Gérant |
| `vendeur` | `vendeur123` | SALES_AGENT | Caissière |
| `stock` | `stock123` | STOCK_MANAGER | — |
| `livreur` | `livreur123` | DELIVERY | Livreur |
| `comptable` | `comptable123` | ACCOUNTANT | — |

Sur `/login`, le menu **Mode d’accès** (liste déroulante) préremplit l’identifiant et le mot de passe pour Super Admin, Admin, Livreur, Caissière et Gérant.

## Tests

```bash
pnpm --filter @eclat-plus/api test
```

Couvre auth, stocks, commandes, livraisons, finances, rapports, achats, **users/audit**, et le **parcours boutique** (ouverture → vente → livraison → reversement → clôture).

## Migration prototype (optionnel)

Si une base SQLite legacy est disponible :

```bash
pnpm tsx tooling/scripts/migrate-from-legacy.ts --sqlite legacy/data/eclat-plus.sqlite --dry-run
```

Sinon le seed suffit — voir [`tooling/scripts/migrate-from-legacy.md`](./tooling/scripts/migrate-from-legacy.md).

## Auth (rappel V1)

- JWT **access** pur (pas de refresh token / table sessions).
- Durée : `JWT_EXPIRES_IN` (défaut `8h`).
- Logout = audit ; révocation immédiate = désactiver l’utilisateur (`isActive=false`).
- Rate-limit login : 8 tentatives / minute / IP (Throttler).

## Suite

Déploiement VPS / Docker : [`DEPLOYMENT.md`](./DEPLOYMENT.md).
