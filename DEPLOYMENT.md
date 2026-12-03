# Déploiement — ECLAT-PLUS

Guide FR pour un déploiement typique **VPS + Docker** (CI possible).  
**Hors scope** : provisionner un cloud payant sans credentials ; stores mobiles (Expo EAS).

## Architecture runtime

```text
[ Navigateur / Expo ] ──HTTPS──► [ Reverse proxy (Caddy/Nginx) ]
                                      │
                      ┌───────────────┴───────────────┐
                      ▼                               ▼
               [ Next.js web ]                 [ NestJS API :3001 ]
                                                      │
                                                      ▼
                                               [ PostgreSQL 16 ]
```

Secrets : uniquement via `.env` / variables d’environnement — **jamais** dans Git.

## Checklist pré-prod

1. `JWT_SECRET` aléatoire (≥ 32 caractères) — distinct du `.env.example`
2. `POSTGRES_PASSWORD` fort
3. `CORS_ORIGIN` = origine(s) réelle(s) du web (et Expo si besoin)
4. `NEXT_PUBLIC_API_URL` / `EXPO_PUBLIC_API_URL` = URL publique HTTPS de l’API
5. HTTPS (Let’s Encrypt) devant le reverse proxy
6. Sauvegardes Postgres planifiées (`pg_dump` quotidien)
7. Comptes seed **changés** ou désactivés après premier login Super Admin

## Auth & sécurité (V1)

| Point | Comportement |
|-------|----------------|
| Sessions | JWT access **pur** — pas de refresh / table sessions |
| Durée | `JWT_EXPIRES_IN` (défaut `8h`) |
| Révocation | Désactiver l’utilisateur → 401 au prochain appel |
| Login | Rate-limit 8 / min ; audit `LOGIN` / `LOGIN_FAIL` |
| Headers | `helmet` sur l’API |
| DTOs | `ValidationPipe` whitelist + `forbidNonWhitelisted` |
| RBAC | Guards JWT + rôles sur chaque module sensible |

## Docker Compose prod

Fichier : [`docker-compose.prod.yml`](./docker-compose.prod.yml) + [`Dockerfile`](./Dockerfile) (cible `api`).

```bash
cp .env.example .env
# Éditer : JWT_SECRET, POSTGRES_PASSWORD, CORS_ORIGIN

docker compose -f docker-compose.prod.yml up -d --build

# Migrations (one-shot)
docker compose -f docker-compose.prod.yml run --rm api \
  node -e "console.log('Préférer prisma CLI via image deps — ou exécuter depuis CI')"
```

Recommandation CI : job qui build l’image, pousse le registry, puis sur le VPS :

```bash
docker compose -f docker-compose.prod.yml pull
docker compose -f docker-compose.prod.yml up -d
# migrate deploy avec le même DATABASE_URL
pnpm db:migrate   # depuis un runner ayant accès au réseau DB, ou container one-shot avec prisma
```

### Web Next.js

Deux options courantes :

1. **Vercel / Node hébergé** : build `pnpm --filter @eclat-plus/web build` + `start`, env `NEXT_PUBLIC_API_URL=https://api.votredomaine.ci/api/v1`
2. **Même VPS** : process `next start` derrière le proxy (port 3000)

## Reverse proxy (exemple Caddy)

```caddy
api.votredomaine.ci {
  reverse_proxy localhost:3001
}

app.votredomaine.ci {
  reverse_proxy localhost:3000
}
```

## Pipeline CI typique

1. `pnpm install --frozen-lockfile`
2. `pnpm --filter @eclat-plus/shared build`
3. `pnpm --filter @eclat-plus/api test` (Postgres service)
4. `pnpm build`
5. Build / push image Docker `eclat-plus-api`
6. Deploy VPS + `prisma migrate deploy`
7. (Optionnel) seed **uniquement** sur environnement neuf — pas en prod déjà peuplée

## Santé & supervision

- `GET /api/v1/health`
- Logs container : `docker compose -f docker-compose.prod.yml logs -f api`
- Journal métier : UI `/audit` (Admin / Super Admin) + table `audit_logs`

## Migration données legacy

Voir [`tooling/scripts/migrate-from-legacy.md`](./tooling/scripts/migrate-from-legacy.md).  
Sans fichier SQLite : s’appuyer sur le seed démo.

## Rollback

1. Redeployer l’image / commit précédent  
2. Migrations Prisma : prévoir migrations **backward-compatible** ; restauration `pg_dump` si migration destructive  

## Installation locale

Voir [`INSTALLATION.md`](./INSTALLATION.md).
