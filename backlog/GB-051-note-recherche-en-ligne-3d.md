# GB-051 — Étape Héros 3D : note sur la recherche en ligne alors que la carte est masquée

- **Type** : UX · **Priorité** : basse · **Statut** : fait
- **Origine** : workflow petits tickets (2026-12-07)

## Constat

Dans un projet 3D, le panneau de la bibliothèque de l'étape Héros affiche la note « Pour l'instant, la recherche en ligne ne marche que pour les jeux en 2D : ... » (clé `onlineOnly2d`), alors qu'aucune carte de recherche en ligne n'existe en 3D. Comportement existant et testé (`HeroStep.test.tsx`), mais il parle d'une fonction que l'enfant ne voit pas.

## Piste de correction

Retirer la note en 3D (ou ne la garder que si la carte est visible) et adapter le test de `HeroStep`.

## Décision (utilisateur, 2026-12-08)

Retirer la note en 3D et adapter le test de `HeroStep`.

## Réalisé (2026-12-08)

La note 3D est retirée de l'étape Héros, la clé `onlineOnly2d` supprimée des locales, CONTRACTS.md mis à jour. Vérifié par le test HeroStep et par Playwright (projet 3D, FR et EN : 3 cartes, aucune note).
