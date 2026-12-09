# GB-133 — Ancien slot `tree` d'`explore-3d` refusé pour les projets existants

- **Type** : Bug · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow 2026-12-09 (GB-117, GB-118)

## Constat

GB-117 remplace le slot `tree` par `landmark`/`prop`/`border`. Pour les projets créés avant, `PUT /slots/tree` est refusé et `reapplyTheme` laisse un `tree` périmé. Les projets déployés sont des données de test : la perte a été acceptée, sans trace dans la documentation.

## Piste de correction

Migrer `tree` vers `landmark` à l'ouverture du projet (comme GB-122 pour le ciel), ou documenter l'abandon dans CONTRACTS.


## Réalisation

`migrateTreeSlot` (`game-refresh.ts`) déplace `tree` vers `landmark` (un `landmark` existant gagne) pour les jeux explore-3d, dans la même passe de rafraîchissement ; documenté dans CONTRACTS. Test : `game-refresh.test.ts`. Limite : la migration a lieu au démarrage du serveur / à la restauration, pas à chaque ouverture. Vérifié : `npm run test`, `typecheck`, `lint`, `format:check` verts.
