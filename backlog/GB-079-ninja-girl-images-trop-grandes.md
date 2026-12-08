# GB-079 — Marche de Ninja Girl en images 184x256, bien plus grande que les autres héros

- **Type** : Amélioration · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow workflow 4 (2026-12-07)

## Constat

Télécharger ninja-girl-free-sprite donne une marche de 10 images en 184x256 px, alors que les héros pixel art font 10 à 30 px. Pas une régression, constaté lors de vrais téléchargements ; les images ne sont réduites que pour tenir dans 256 px.

## Piste de correction

Vérifier la taille affichée dans les gabarits plateforme (héros dessinés à quelques dizaines de px) et envisager de réduire à environ 128 px au téléchargement les grandes images de héros hors pixel art, pour économiser mémoire et bande passante.

## Décision (utilisateur, 2026-12-08)

Réduire à 128 px au plus, au téléchargement, les grandes images de héros hors pixel art.

## Réalisé (2026-12-08)

`MAX_HERO_SIDE` passe à 128 px et `fitHero` réduit aussi les images uniques et planches découpées non pixel art. Vérifié par tests et par téléchargement de Ninja Girl : toutes les images font au plus 128 px, la marche s'anime.
