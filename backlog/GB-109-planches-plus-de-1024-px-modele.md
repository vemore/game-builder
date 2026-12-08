# GB-109 — Planches de plus de 1024 px jamais montrées au modèle qui nomme les poses

- **Type** : Amélioration · **Priorité** : Basse · **Statut** : prêt
- **Origine** : workflow 2026-12-08

## Constat

`MAX_SHOWN_SHEET` = 1024 dans `apps/server/src/assets/sprite-sheet.ts` : au-delà, la planche d'origine n'est pas jointe (GB-078), le modèle ne voit pas les titres et une planche à une seule ligne ne donne aucun appel.

## Piste de correction

Joindre une version réduite ou relever la limite, en vérifiant que les titres restent lisibles.
