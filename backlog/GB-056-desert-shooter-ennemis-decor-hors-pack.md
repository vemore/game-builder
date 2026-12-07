# GB-056 — Pack Désert Shooter : ennemi et décor de l'aperçu non tirés du pack

- **Type** : Donnée · **Priorité** : Basse · **Statut** : prêt
- **Origine** : workflow tickets prêts (2026-12-07)

## Constat

Sur la carte Désert pixel art, l'ennemi vient de kenney-tiny-battle et les objets d'autres packs (kenney-monochrome-pirates) ; le décor est vide. Les ennemis du pack (Enemies/Tiles, 4 monstres de 4 images) et son décor (cactus, rochers, caisses dans Tiles/Tiles) sont des tuiles numérotées qu'aucune règle par nom ne reconnaît (suite de GB-027).

## Piste de correction

Ajouter une surcharge curée comme classify.groundTiles (classify.enemyTiles / decorTiles dans sources.json), ou indexer la planche Enemies comme animations (4 images par monstre).
