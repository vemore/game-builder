# GB-034 — Phaser charge deux fois la première image d'une animation de thème

- **Type** : Dette · **Priorité** : basse · **Statut** : prêt
- **Origine** : workflow GB-022 (2026-12-07)

## Constat

Dans platformer-2d et topdown-2d, un emplacement avec animation charge son image fixe `url` comme `art_<slot>` puis la même première image sous une clé `gbanim_` via `loadAnimation` : l'image est téléchargée et décodée deux fois.

## Piste de correction

Quand un emplacement a une animation, sauter `art_<slot>` et créer le sprite depuis `textureOf(anim)` ; garder `art_<slot>` seulement pour les emplacements sans animation.
