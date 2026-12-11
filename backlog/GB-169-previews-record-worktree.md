# GB-169 — previews:record échoue dans un worktree sans data/assets

- **Type** : Dette · **Priorité** : Basse · **Statut** : prêt
- **Origine** : workflow du 2026-12-11 (constat hors sujet)

## Constat

Le hook pre-commit exige des aperçus à jour quand un gabarit change, mais previews:record ne marche pas dans un worktree neuf : il faut --assets et --vision vers la bibliothèque déployée, sinon l'échec porte sur des thèmes absents de l'index, avec un message peu clair.

## Piste de correction

Documenter dans CLAUDE.md ou dans le message du hook la commande avec --assets ~/docker/game-builder/data/assets --vision ~/docker/game-builder/data/state/pack-vision.json, ou la prendre par défaut si data/assets est absent.
