# GB-068 — Chauve-souris et robots de kenney-pixel-platformer : 3e image et poses écrasées inutilisées

- **Type** : Donnée · **Priorité** : Basse · **Statut** : à affiner
- **Origine** : workflow workflow 4 (2026-12-07)

## Constat

La planche Characters a une 3e pose pour la chauve-souris (tuile 26), les robots foreuses (17), petits (20) et grands (23), et les monstres de Desert Shooter une 4e pose écrasée par ligne. Seules deux (ou trois) servent dans les marches d'ennemis, et aucune animation hurt n'existe : un ennemi écrasé rétrécit simplement.

## Piste de correction

Ajouter des entrées hurt d'une image via classify.animations (aussi pour kenney-pixel-platformer) et les utiliser pour l'effet d'écrasement dans les gabarits.

## Questions ouvertes

- Quelles poses servent de hurt ?
