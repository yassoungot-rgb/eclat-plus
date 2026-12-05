# ECLAT-PLUS — Application mobile (Expo)

Espace terrain **React Native / Expo** branché sur l’API GEST live (`https://eclat-plus.apps.grok.bot/api`).

## Prérequis

- Node.js 20+
- pnpm (monorepo)
- [Expo Go](https://expo.dev/go) sur smartphone **ou** build APK natif

## Configuration API

```bash
cd apps/mobile
cp .env.example .env
```

| Variable | Défaut | Notes |
|----------|--------|--------|
| `EXPO_PUBLIC_API_URL` | `https://eclat-plus.apps.grok.bot/api` | Surcharge editable à l’écran de connexion. Hôte nu (`https://…`) → `/api` ajouté automatiquement. |

## Lancer (Expo Go)

```bash
pnpm install
pnpm --filter @eclat-plus/shared build
pnpm --filter @eclat-plus/mobile start
```

## Build APK (sideload)

```bash
export EXPO_PUBLIC_API_URL=https://eclat-plus.apps.grok.bot/api
pnpm --filter @eclat-plus/mobile build:apk
```

APK : `apps/mobile/android/app/build/outputs/apk/release/*.apk`

## Auth (GEST)

- `POST /api/auth/login` → `{ token, user }`
- `GET /api/auth/me` → `{ user, roleAccess }`
- Token stocké via **expo-secure-store**
- Rôles : `superadmin`, `admin`, `vendeur`, `magasinier`, `livreur`, `comptable`, …

## Écrans

| Rôle | Écrans |
|------|--------|
| **livreur** | Missions (`GET /deliveries/mine`), détail, `PATCH /deliveries/:id/status` |
| **autres** | Accueil (dashboard finance), ventes, stocks, livraisons, finances, rapports |

## Qualité

```bash
pnpm --filter @eclat-plus/mobile typecheck
```

## Hors scope

Publication Play Store / App Store, notifications push, offline-first complet.
