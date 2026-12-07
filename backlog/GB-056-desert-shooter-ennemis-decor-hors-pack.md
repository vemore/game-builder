# GB-056 — Pack Désert Shooter : ennemi et décor de l'aperçu non tirés du pack

- **Type** : Donnée · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow tickets prêts (2026-12-07)

## Constat

Sur la carte Désert pixel art, l'ennemi vient de kenney-tiny-battle et les objets d'autres packs (kenney-monochrome-pirates) ; le décor est vide. Les ennemis du pack (Enemies/Tiles, 4 monstres de 4 images) et son décor (cactus, rochers, caisses dans Tiles/Tiles) sont des tuiles numérotées qu'aucune règle par nom ne reconnaît (suite de GB-027).

## Piste de correction

Ajouter une surcharge curée comme classify.groundTiles (classify.enemyTiles / decorTiles dans sources.json), ou indexer la planche Enemies comme animations (4 images par monstre).

## Avancement

- 2026-12-07, **fait** (revérifié : les monstres de `PNG/Enemies/Tiles` et le décor de `PNG/Tiles/Tiles` n'étaient reconnus par aucune règle de nom ; l'ennemi venait de Tiny Battle).
  - Les deux pistes ont été faites. **Rôles** (`pack-roles.ts`) : quatre ennemis animés (3 images de marche chacun, la 4e image de chaque rangée est une pose aplatie), gemmes (cristal violet, coffre doré) et huit éléments de décor (cactus, petit cactus, rochers, pic de sable, tonneau, caisse, panneau). Sur l'index réel, la carte Désert pixel art donne `enemy` / `enemy2` = monstres du pack, `gem` et `decor` / `decor2` / `decor3` = tuiles du pack ; seule la pièce reste empruntée (Monochrome Pirates, le pack n'a pas de pièce).
  - **Animations indexées** : nouvelle clé `classify.animations` de `sources.json` (animations choisies à la main pour les packs aux tuiles numérotées, validée par `loadSources`) lue par `groupAnimations(..., { curated })` : `animations.json` contient maintenant `kenney-desert-shooter-pack/anim/monster-{teal,purple,yellow,blue}-walk`, utilisables par `search_assets` / `get_animation`. Contrat : CONTRACTS I.5 point 7.
  - Tests : `animations.test.ts`, `sources.test.mjs`, `theme-data.test.ts`.
