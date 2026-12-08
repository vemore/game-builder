# GB-114 — Le ciel 3D n'est pas choisissable par l'enfant dans le studio

- **Type** : Amélioration · **Priorité** : Basse · **Statut** : à affiner
- **Origine** : workflow 2026-12-08

## Constat

Les PNG de skybox ne sont pas des entrées du manifest, donc `POST slot` avec `assetId` ne peut pas les viser ; seul l'interrupteur `useSkyImage` est exposé.

## Piste de correction

Question : indexer les skyboxes comme entrées image, ou ajouter un choix (jour, nuit, espace) dans les paramètres ?
