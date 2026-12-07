# GB-053 — Animaux de Ferme et d'animal-pack-redux sans animation

- **Type** : Fonctionnel · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow tickets prêts (2026-12-07)

## Constat

Les ennemis choisis pour Ferme (poule tiny-farm) et Animaux (serpent animal-pack-redux) sont des images fixes : seul un petit mouvement du gabarit les anime. GB-022 demandait de préférer les animations.

## Piste de correction

Faire flotter ou rebondir légèrement les ennemis à image fixe dans platformer-2d et topdown-2d (tween d'échelle ou d'angle), ou créer des animations de 2 images par miroir et décalage pour les packs d'animaux.

## Avancement

- 2026-12-07, **fait** (revérifié : les ennemis à image fixe — poule tiny-farm, serpent animal-pack-redux, et tout dessin du pack sans animation — restaient immobiles hors du déplacement).
  - `templates/_shared/gb-anim.js` : `wobbleAngle(timeMs, phase, speed)` (inclinaison douce de 7 degrés au plus, environ 2 balancements par seconde) et `prefersReducedMotion()`. Seul l'angle change (pas l'échelle : un changement d'échelle redimensionnerait le corps physique d'Arcade), les collisions sont inchangées.
  - `platformer-2d` et `topdown-2d` : un ennemi dont l'emplacement d'art est une image fixe (pas d'animation `anim_enemy`) se balance sur ses pieds ; en vue du dessus seulement quand il marche, il se redresse à l'arrêt ; les chauves-souris (plateforme) plus lentement. Rien ne bouge avec `prefers-reduced-motion`. Les ennemis dessinés par le gabarit et les animations de pack ne changent pas.
  - Test : `gb-anim.test.mjs` ; empreintes des aperçus rafraîchies (`previews:record --rehash`, le rendu ne change pas : l'aperçu n'a pas d'ennemi en art).
  - Non fait : animations de 2 images par miroir pour les packs d'animaux (le balancement suffit).
