# GB-023 — kenney-mini-arcade déclaré en sprites 2D alors que le pack est un kit 3D

- **Type** : Bug · **Priorité** : basse · **Statut** : fait
- **Origine** : workflow GB-022 (2026-12-07)

## Constat

assets-tools/sources.json classe kenney-mini-arcade en `sprite` (tags 2d, arcade, pixel-art). Le pack sur disque contient Models/{FBX,GLB,OBJ} et une texture : c'est un kit 3D. La classification par les noms détecte désormais la 3D (cartoon-3d, thème abstract), mais le manifest indexe encore sa texture PNG comme sprite 2D.

## Piste de correction

Corriger sources.json (kind `model`, tags 3d), vérifier si un vrai pack Mini Arcade 2D était voulu, puis ré-indexer.

## Avancement

Fait (2026-12-07) : sources.json : kind `model`, tags `3d`, `arcade` (le pack Models/GLB+FBX+OBJ est un kit 3D ; l'index le classait déjà en 3D par les noms, seul le manifest le voyait en sprite 2D). Aucun pack Mini Arcade 2D n'était voulu. Ré-indexé sur l'instance déployée.
