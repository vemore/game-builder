# GB-096 — Packs retirés de sources.json encore présents dans les données déployées

- **Type** : Dette · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow 2026-12-08

## Constat

`kenney-animated-characters-3` et `kenney-block-pack` (retirés par GB-063) restent dans `data/assets` du conteneur. L'indexeur les ignore et répète l'avertissement « Orphan pack » à chaque démarrage ; `deploy/start.mjs` ne purge pas, par décision de GB-063.

## Piste de correction

Lancer une fois `node assets-tools/src/index.mjs --purge-orphans` dans le conteneur (données de test) après avoir vérifié qu'aucun projet ne référence ces fichiers.

## Réalisation

- Aucun projet de `data/projects` ne référençait les deux packs (grep). `node assets-tools/src/index.mjs --purge-orphans` lancé dans le conteneur redéployé : les deux dossiers sont purgés et l'avertissement « Orphan pack » ne revient plus. L'index (`packs.json`) a aussi été régénéré avec les `groundTiles` de GB-092, GB-106 et GB-107.
- Reste à voir dans le vrai Chrome : rien de particulier.
