# GB-109 — Planches de plus de 1024 px jamais montrées au modèle qui nomme les poses

- **Type** : Amélioration · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow 2026-12-08

## Constat

`MAX_SHOWN_SHEET` = 1024 dans `apps/server/src/assets/sprite-sheet.ts` : au-delà, la planche d'origine n'est pas jointe (GB-078), le modèle ne voit pas les titres et une planche à une seule ligne ne donne aucun appel.

## Piste de correction

Joindre une version réduite ou relever la limite, en vérifiant que les titres restent lisibles.

## Réalisation

- `MAX_SHOWN_SHEET` passé de 1024 à 2048 : toutes les planches analysées sont montrées au modèle. Test avec une planche de 1200 px.
- Reste à voir dans le vrai Chrome : Le modèle n'a pas été vu lisant les titres d'une planche de plus de 1024 px (aucune fixture de cette taille).
