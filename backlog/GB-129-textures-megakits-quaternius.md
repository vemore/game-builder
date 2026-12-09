# GB-129 — Deux méga-kits Quaternius référencent des textures absentes à côté des glTF

- **Type** : Bug · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow 2026-12-09 (GB-117, GB-118)

## Constat

Les packs `quaternius-fantasy-props` et `quaternius-modular-scifi` livrent des glTF dont les URI d'image n'existent pas (94 fichiers sur 94 et 179 sur 191) : les textures sont dans `Textures/`. Tout autre consommateur de ces modèles (code écrit par l'IA, aperçus de héros) reçoit des 404 sans en-têtes CORS. Les gabarits 3D contournent le problème par `fixTextureUrl` dans `templates/_shared/assets.js` (testé).

## Piste de correction

Faire placer ou lier les textures à côté des modèles par le téléchargeur ou l'indexeur, puis retirer `fixTextureUrl`.

## Réalisation

Nouveau module `assets-tools/src/lib/gltf-textures.mjs` (`relinkGltfTextures`) : les URI d'image des `.gltf` qui ne pointent sur aucun fichier sont réécrites en chemin relatif vers l'image du même nom (dossier `Textures/` en priorité). Appelé par le téléchargeur après extraction des packs 3D et par l'indexeur à chaque passage (les installations existantes sont corrigées au prochain démarrage du conteneur) ; idempotent. Vérifié sur une copie des vrais packs : fantasy-props 94/94 et modular-scifi 179/191 réécrits, 0 non résolu, second passage sans changement. `fixTextureUrl` et son `LoadingManager` sont retirés de `explore-3d` et `race-3d` (`assets.js`, restés identiques) et son test remplacé par `assets-tools/test/gltf-textures.test.mjs`. Docs : CONTRACTS (paragraphe GB-117). Les jeux déjà générés n'ont pas besoin de changement : ils chargent les glTF corrigés de la bibliothèque.
