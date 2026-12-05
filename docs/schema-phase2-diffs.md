# Diffs schéma Prisma Phase 2 vs draft Phase 1

Source draft : Project store `docs/schema-prisma-draft.prisma`.  
Schéma runtime : `prisma/schema.prisma`.

| Changement | Détail |
|------------|--------|
| En-tête / marque | Commentaires « Cosmétic Manager » → **ECLAT-PLUS** |
| Rôles | Codes : `SUPER_ADMIN`, `ADMIN`, `MANAGER`, `SALES_AGENT`, `STOCK_MANAGER`, **`DELIVERY`** (remplace le commentaire `COURIER` du draft), `ACCOUNTANT` |
| Caisse | Commentaire V1 : **une seule caisse** active (seed « Caisse principale ») ; modèle inchangé |
| Settings | Clés seed : `store.name=ECLAT-PLUS`, `currency=XOF`, `ca.policy=PAID_OR_DELIVERED`, `payments.partial=false` |
| Montants | Toujours **Int FCFA** (inchangé) |
| Acomptes | Enum `PaymentStatus.PARTIAL` conservé pour évolution ; règle métier V1 = tout-ou-rien (`payments.partial=false`) |

Aucune table retirée par rapport au draft. Les modules métier (commandes, livraisons…) restent hors scope Phase 2 côté API/UI.

## Phase 4 — champs Order

| Champ | Détail |
|-------|--------|
| `deliveryDistrict` | Quartier (livraison) |
| `tiktokLiveId` | Id live TikTok optionnel |
| Index | `customerPhone`, `tiktokLiveId`, `number` |
