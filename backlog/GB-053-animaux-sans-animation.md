# GB-053 — Animaux de Ferme et d'animal-pack-redux sans animation

- **Type** : Fonctionnel · **Priorité** : Basse · **Statut** : prêt
- **Origine** : workflow tickets prêts (2026-12-07)

## Constat

Les ennemis choisis pour Ferme (poule tiny-farm) et Animaux (serpent animal-pack-redux) sont des images fixes : seul un petit mouvement du gabarit les anime. GB-022 demandait de préférer les animations.

## Piste de correction

Faire flotter ou rebondir légèrement les ennemis à image fixe dans platformer-2d et topdown-2d (tween d'échelle ou d'angle), ou créer des animations de 2 images par miroir et décalage pour les packs d'animaux.
