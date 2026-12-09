# GB-122 — Les projets 3D existants n'ont pas le paramètre `sky` (GB-114)

- **Type** : Amélioration · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow 2026-12-09 (GB-114)

## Constat

`game.config.json` est copié à la génération : les jeux explore-3d créés avant GB-114 n'ont pas le paramètre `sky`. Ils marchent comme `auto`, mais l'enfant ne peut pas choisir de ciel tant que l'IA ou un rafraîchissement n'ajoute pas le paramètre.

## Piste de correction

Étendre le mécanisme de rafraîchissement (`apps/server/src/store/game-refresh.ts`) pour ajouter les paramètres manquants du gabarit aux jeux existants, ou accepter que seuls les nouveaux jeux l'aient (données de test).


## Réalisation

Ajout des paramètres manquants du gabarit (`addMissingParams` dans `game-refresh.ts`) à `game.config.json` des jeux existants, au démarrage du serveur et à la restauration d'une étape (appelé par `ProjectStore.refreshOne`). Test : `apps/server/test/game-refresh.test.ts`. Vérifié : `npm run test`, `typecheck`, `lint`, `format:check` verts.
