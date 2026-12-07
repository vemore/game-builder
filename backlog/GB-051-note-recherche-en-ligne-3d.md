# GB-051 — Étape Héros 3D : note sur la recherche en ligne alors que la carte est masquée

- **Type** : UX · **Priorité** : basse · **Statut** : à affiner
- **Origine** : workflow petits tickets (2026-12-07)

## Constat

Dans un projet 3D, le panneau de la bibliothèque de l'étape Héros affiche la note « Pour l'instant, la recherche en ligne ne marche que pour les jeux en 2D : ... » (clé `onlineOnly2d`), alors qu'aucune carte de recherche en ligne n'existe en 3D. Comportement existant et testé (`HeroStep.test.tsx`), mais il parle d'une fonction que l'enfant ne voit pas.

## Piste de correction

Retirer la note en 3D (ou ne la garder que si la carte est visible) et adapter le test de `HeroStep`.

## Questions ouvertes

- La note doit-elle rester pour expliquer pourquoi la recherche en ligne manque en 3D ?
