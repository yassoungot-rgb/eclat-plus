# ECLAT-PLUS — Application mobile (Expo)

Espace terrain **React Native / Expo** branché sur la même API NestJS que le web (`/api/v1`).

## Prérequis

- Node.js 20+
- pnpm (monorepo)
- API locale démarrée (`pnpm --filter @eclat-plus/api dev` ou `pnpm dev`)
- [Expo Go](https://expo.dev/go) sur smartphone **ou** simulateur iOS/Android

## Configuration API

```bash
cd apps/mobile
cp .env.example .env
```

Variable :

| Variable | Défaut | Notes |
|----------|--------|--------|
| `EXPO_PUBLIC_API_URL` | `http://localhost:3001/api/v1` | Sur **appareil physique**, remplacer `localhost` par l’IP LAN de la machine (ex. `http://192.168.1.20:3001/api/v1`). Autoriser CORS côté API si besoin. |

## Lancer (Expo Go)

Depuis la racine du monorepo :

```bash
pnpm install
pnpm --filter @eclat-plus/shared build
pnpm --filter @eclat-plus/mobile start
```

Puis scanner le QR code avec Expo Go (Android) ou l’appareil photo (iOS).

Autres commandes :

```bash
pnpm --filter @eclat-plus/mobile android
pnpm --filter @eclat-plus/mobile ios
pnpm --filter @eclat-plus/mobile web
```

## Build natif (EAS / local)

Hors scope publication stores. Pour un build de développement :

```bash
# depuis apps/mobile, avec Expo CLI / EAS installé
npx expo prebuild
npx expo run:android
# ou
npx expo run:ios
```

## Auth

Login JWT réel (`POST /auth/login`) · token stocké via **expo-secure-store** · logout (`POST /auth/logout`).

Comptes seed (voir `.env.example` racine) : `livreur` / `livreur123`, `gerant` / `gerant123`, etc.

## Écrans par rôle

| Rôle | Écrans mobiles |
|------|----------------|
| **DELIVERY** (livreur seul) | Missions, détail (client / adresse / produits), statut, encaissement CI, observation, demande reversement |
| **SUPER_ADMIN / ADMIN / MANAGER / SALES_AGENT / ACCOUNTANT / STOCK_MANAGER** | Accueil boutique ; modules **affichés seulement si l’API autorise** : dashboard résumé, commandes (lecture), stocks/alertes, livraisons suivi, encaissements/caisse/créances, rapports JSON |

Aucun bouton fictif : un module sans permission n’apparaît pas.

## Qualité

```bash
pnpm --filter @eclat-plus/mobile typecheck
```

## Hors scope Phase 8

Publication Play Store / App Store, notifications push, offline-first complet, fournisseurs.
