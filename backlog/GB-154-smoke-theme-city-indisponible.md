# GB-154 — Smoke : thème 3D city indisponible avec la bibliothèque du dépôt principal

- **Type** : Outillage / données · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow 2026-12-09 (GB-127)

## Constat

Avec la bibliothèque data/assets du dépôt principal, npm run smoke s'arrête sur race3d : theme "city" is not available. Avec ~/docker/game-builder/data/assets, il continue. Le profil installé dans le dépôt principal ne contient probablement pas les packs 3D de la ville.

## Piste de correction

Documenter dans CLAUDE.md qu'il faut le profil full ou --assets ~/docker/game-builder/data/assets, ou ajouter au préflight du test de fumée un message clair comme celui de record.mjs.

## Résolution

Préflight `checkGameThemes` dans `tools/smoke/smoke.mjs` : avant de jouer, chaque jeu de `GAMES` retenu (`GB_SMOKE_GAMES` respecté) doit avoir son thème dans `/api/themes` pour sa dimension, son genre, son style et sa vue ; sinon le test s'arrête avec un message qui nomme les jeux et les thèmes absents et propose le profil full ou `--assets ~/docker/game-builder/data/assets`. Vérifié avec un thème bidon. Documenté dans `CLAUDE.md`.
