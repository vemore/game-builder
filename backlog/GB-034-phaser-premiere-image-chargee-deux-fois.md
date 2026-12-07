# GB-034 — Phaser charge deux fois la première image d'une animation de thème

- **Type** : Dette · **Priorité** : basse · **Statut** : fait
- **Origine** : workflow GB-022 (2026-12-07)

## Constat

Dans platformer-2d et topdown-2d, un emplacement avec animation charge son image fixe `url` comme `art_<slot>` puis la même première image sous une clé `gbanim_` via `loadAnimation` : l'image est téléchargée et décodée deux fois.

## Piste de correction

Quand un emplacement a une animation, sauter `art_<slot>` et créer le sprite depuis `textureOf(anim)` ; garder `art_<slot>` seulement pour les emplacements sans animation.

Fait (2026-12-07) : quand l'image fixe d'un emplacement est la première image de son animation (même URL), `GameScene` (platformer-2d, topdown-2d) ne la charge plus sous `art_<slot>` : `aliasStillPicture` (gb-anim.js) crée la texture `art_<slot>` à partir de l'image déjà décodée (`gbanim_`) dans `create()`. Les autres cas (URL différente) gardent le chargement séparé. Tests ajoutés (gb-anim.test.mjs).
