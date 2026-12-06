# ECLAT-PLUS — Application mobile (Expo)

Client terrain aligné sur l’API GEST live (`https://eclat-plus.apps.grok.bot/api`), modules web par rôle.

## Modules (selon `roleAccess`)

| Module web | Écran mobile |
|------------|--------------|
| Tableau de bord | `/boutique` |
| Stock | liste + CRUD + ajustement |
| Ventes | liste + nouvelle vente + annulation Super Admin |
| Livraisons | liste + création + statuts + confirm paiement |
| Livreurs | liste + création/édition |
| Finances / Fournisseurs / Achats / Dépenses / Trésorerie | écrans dédiés |
| Rapports | bilans période |
| Utilisateurs | comptes + resets MDP |
| Auth | login, demande d’accès, mot de passe oublié |
| Livreur | `/courier` (missions) |

## Config

```bash
EXPO_PUBLIC_API_URL=https://eclat-plus.apps.grok.bot/api
```

URL editable à la connexion. Hôte nu → `/api` ajouté.

## Build APK

```bash
export EXPO_PUBLIC_API_URL=https://eclat-plus.apps.grok.bot/api
pnpm --filter @eclat-plus/mobile build:apk
```

## Omissions volontaires (web only)

- Exports PDF / CSV / JSON fichier
- Éditeur matrice role-access avancé
- Photos d’identité livreurs
- Impression ticket de caisse
