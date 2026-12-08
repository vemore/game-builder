# GB-068 — Chauve-souris et robots de kenney-pixel-platformer : 3e image et poses écrasées inutilisées

- **Type** : Donnée · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow workflow 4 (2026-12-07)

## Constat

La planche Characters a une 3e pose pour la chauve-souris (tuile 26), les robots foreuses (17), petits (20) et grands (23), et les monstres de Desert Shooter une 4e pose écrasée par ligne. Seules deux (ou trois) servent dans les marches d'ennemis, et aucune animation hurt n'existe : un ennemi écrasé rétrécit simplement.

## Piste de correction

Ajouter des entrées hurt d'une image via classify.animations (aussi pour kenney-pixel-platformer) et les utiliser pour l'effet d'écrasement dans les gabarits.

## Décision (utilisateur, 2026-12-08)

À faire : afficher la pose écrasée au lieu de seulement rétrécir l'ennemi. Poses candidates : tuiles 17, 20, 23 et 26, et 4e pose des monstres de Desert Shooter, à confirmer à l'œil pendant le travail.

## Réalisé (2026-12-08)

Les ennemis montrent une pose écrasée (champ `hurtUrl`, texture `art_enemy_hurt`, ~150 ms puis fondu) dans platformer-2d et topdown-2d. Vérifié par tests et `assets.json` d'un jeu déployé ; le clignotement n'a pas été observé en navigateur avec de vraies touches (voir ticket de test).
