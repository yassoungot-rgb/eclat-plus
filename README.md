# ECLAT PLUS (Gest-Eclait+)

Gestion boutique cosmétique en français : stock, ventes, livraisons, livreurs, rapports, auth multi-rôles.

Stack : **Vite + React + TypeScript** (web) · **Express + SQLite** (API) · **Capacitor Android** (APK livreur).

## Lancer en local

```bash
cd /agent/gest-eclait
npm install
npm run dev
```

- Web : http://127.0.0.1:5173 (proxy `/api` → API)
- API : http://127.0.0.1:3001

Scripts utiles :

| Commande | Effet |
|----------|--------|
| `npm run dev` | API + Vite en parallèle |
| `npm run dev:api` | API seule |
| `npm run build` | Build web → `dist/` |
| `npm start` | API prod (sert aussi `dist/`) |
| `npm run cap:sync` | Build + sync Capacitor Android |

### Premier compte

Aucun compte n’est pré-créé. Au premier lancement, l’écran de connexion propose la **création du Super Admin** (`POST /api/auth/setup`, mot de passe ≥ 10 caractères, hash bcrypt). Les autres rôles se créent ensuite via Utilisateurs.

### Variables d’environnement

Voir `.env.example` :

```bash
PORT=3001
VITE_API_URL=                 # vide = relative /api (proxy Vite ou même hôte)
CORS_ORIGINS=http://127.0.0.1:5173,http://localhost:5173
# ECLAT_DATA_DIR=             # défaut : $TMPDIR/eclat-plus-data (hors arbre app)
# SQLITE_PATH=                # défaut : $ECLAT_DATA_DIR/eclat-plus.sqlite
```

Base SQLite : hors arbre du projet (`os.tmpdir()/eclat-plus-data/` par défaut) — jamais sous `dist/` ni un chemin URL-servable.

### HTTPS public (tunnel)

- Primaire : https://eafaf42e44a408.app.lhr.life  
- Secours : https://better-cycles-invite.loca.lt  
- Local : http://127.0.0.1:3001  

Ces tunnels durent tant que la VM / le process tunnel tourne.

## Règles métier clés

- Reçus : `ECLAT-######`
- Paiements : espèces, Wave, mobile money, carte, crédit (COD)
- COD : vente `en_attente` jusqu’à livraison ; statut livraison **livrée** → vente **payée**
- CA rapporté sur la **date de création** de la vente (pas la date de paiement)
- Super Admin : bouton **Annuler** (UI rouge) ; vente annulée exclue du CA
- Téléphones CI : préfixes `01` / `05` / `07`
- Branding : corail `#E34234`, menthe `#F1F9F5`, logo circulaire, Fraunces + Manrope

## APK livreur

Prérequis : JDK 17+, Android SDK, Node.

```bash
export VITE_API_URL=https://<votre-api-publique>
npm install
npm run build
npx cap sync android
cd android && ./gradlew assembleDebug
# → android/app/build/outputs/apk/debug/app-debug.apk
```

Détails : plan APK dans le store projet (`docs/apk-livreur.md`).

## Structure

```
gest-eclait/
  src/           # UI React (FR)
  server/src/    # Express + SQLite
  android/       # Projet Capacitor
  public/logo.*  # Branding
  dist/          # Build web (servi par l’API en prod)
```
