# GB-096 — Packs retirés de sources.json encore présents dans les données déployées

- **Type** : Dette · **Priorité** : Basse · **Statut** : prêt
- **Origine** : workflow 2026-12-08

## Constat

`kenney-animated-characters-3` et `kenney-block-pack` (retirés par GB-063) restent dans `data/assets` du conteneur. L'indexeur les ignore et répète l'avertissement « Orphan pack » à chaque démarrage ; `deploy/start.mjs` ne purge pas, par décision de GB-063.

## Piste de correction

Lancer une fois `node assets-tools/src/index.mjs --purge-orphans` dans le conteneur (données de test) après avoir vérifié qu'aucun projet ne référence ces fichiers.
