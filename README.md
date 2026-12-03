# GEST-ECLAT+ (ECLAT PLUS)

Gestion boutique cosmétique en français : stock, ventes, livraisons, livreurs, rapports, auth multi-rôles.

Stack : **Next.js + React** (web / PWA + API Live Apps) · **Postgres** (prod) / PGlite (local) · **Capacitor Android** (APK, build Vite).

App publiée : https://eclat-plus.apps.grok.bot

## Lancer en local

```bash
npm install
npm run dev
```

- App + API : http://127.0.0.1:3000 (`/api/*` inclus)
- Legacy Vite+Express : `npm run dev:vite` (5173 + 3001)

| Commande | Effet |
|----------|--------|
| `npm run dev` | Next.js (UI + API) |
| `npm run build` | Build Next + migrations Postgres |
| `npm start` | Serveur prod Next |
| `npm run cap:sync` | Build Vite + sync Capacitor Android |

### Premier compte

Aucun setup HTTP public. Si `users` est vide au démarrage, le Super Admin est créé via env serveur :

```bash
BOOTSTRAP_ADMIN_PASSWORD='Aa1!........'  # 12+, maj/min/chiffre/spécial
BOOTSTRAP_ADMIN_USERNAME=admin           # optionnel
```

Alias acceptés : `ADMIN_PASSWORD` / `ADMIN_LOGIN`.

### Variables d’environnement

Voir `.env.example` :

```bash
PORT=3001
VITE_API_URL=                 # vide = /api relative ; APK = URL publique HTTPS
CORS_ORIGINS=http://127.0.0.1:5173,http://localhost:5173,capacitor://localhost,https://localhost,http://localhost,ionic://localhost
BOOTSTRAP_ADMIN_PASSWORD=
```

## Mobile

- **PWA** : ouvrir le site sur le téléphone → Ajouter à l’écran d’accueil (barre bas + safe-area).
- **APK** : `VITE_API_URL=https://eclat-plus.apps.grok.bot` puis `npm run cap:sync` + Gradle. Détails : store `docs/apk-livreur.md`.

## Règles métier clés

- Reçus : `ECLAT-######`
- Paiements : espèces, Wave, mobile money, carte, crédit (COD)
- COD : vente `en_attente` jusqu’à livraison ; **livrée** → vente **payée**
- CA rapporté sur la **date de création** de la vente
- Super Admin : **Annuler** vente ; exclue du CA
- Téléphones CI : `01` / `05` / `07`
- Branding : corail `#E34234`, menthe `#F1F9F5`, Fraunces + Manrope

## Structure

```
src/           # UI React (FR) + PWA
server/src/    # Express + SQLite
android/       # Projet Capacitor
public/        # Logo, manifest, service worker
dist/          # Build web
```
