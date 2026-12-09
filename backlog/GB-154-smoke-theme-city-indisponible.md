# GB-154 — Smoke : thème 3D city indisponible avec la bibliothèque du dépôt principal

- **Type** : Outillage / données · **Priorité** : Basse · **Statut** : prêt
- **Origine** : workflow 2026-12-09 (GB-127)

## Constat

Avec la bibliothèque data/assets du dépôt principal, npm run smoke s'arrête sur race3d : theme "city" is not available. Avec ~/docker/game-builder/data/assets, il continue. Le profil installé dans le dépôt principal ne contient probablement pas les packs 3D de la ville.

## Piste de correction

Documenter dans CLAUDE.md qu'il faut le profil full ou --assets ~/docker/game-builder/data/assets, ou ajouter au préflight du test de fumée un message clair comme celui de record.mjs.
