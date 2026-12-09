# GB-165 — Textures glTF des packs Quaternius bloquées par CORS (thèmes low-poly castle et scifi)

- **Type** : Bug · **Priorité** : Moyenne · **Statut** : fait
- **Origine** : déploiement final du workflow 2026-12-09 (`npm run smoke:3d-themes`)

## Constat

`npm run smoke:3d-themes` signale 4 problèmes : `explore-3d-low-poly-castle`, `explore-3d-low-poly-scifi`, `race-3d-low-poly-castle`, `race-3d-low-poly-scifi`. Le chargeur glTF ne peut pas lire les textures `T_Trim_*_BaseColor/ORM/Normal.png` de `quaternius-fantasy-props-megakit` : « blocked by CORS policy ... from origin 'null' ». Le décor se pose (modèles + primitives de repli) mais sans texture. À vérifier si la cause est une origine `null` (iframe sandbox, CSP) et si le jeu déployé est touché aussi.

## Piste de correction

Servir `/assets/` avec `Access-Control-Allow-Origin: *` (apps/server/src/routes/static.ts) ou charger les textures sans CORS ; vérifier avec la capture des thèmes low-poly.

## Réalisation

Pas de défaut de code. Les captures ont été prises sur la bibliothèque déployée avant que l'indexeur du conteneur relancé ne réécrive les URI des textures (GB-129, `relinkGltfTextures`) : les anciennes URI menaient à des fichiers absents, d'où des 404 sans en-tête CORS, que le navigateur présente comme une erreur CORS. Après la passe de l'indexeur (fin à 18:54 UTC), les glTF pointent vers `../../Textures/…`, `/assets/` répond 200 avec `access-control-allow-origin: *`, et `npm run smoke:3d-themes -- --themes castle,scifi` donne les 8 captures sans erreur, textures visibles.
