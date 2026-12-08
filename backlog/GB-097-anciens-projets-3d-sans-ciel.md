# GB-097 — Anciens projets 3D : pas de slot `sky` ni de nom de ciel dans les crédits

- **Type** : Amélioration · **Priorité** : Basse · **Statut** : à affiner
- **Origine** : workflow 2026-12-08

## Constat

Seuls les jeux 3D générés après GB-062 reçoivent le ciel (slot et `sky.js`) ; les anciens gardent le ciel uni. Ceux dont le slot `sky` n'a pas de `name` affichent « sky » dans les crédits.

## Piste de correction

Question : étendre `refreshGames` (`game-refresh.ts`) pour copier `sky.js`, ajouter le slot et déduire le nom (`skyName`), ou laisser tel quel puisque ce sont des données de test ?
