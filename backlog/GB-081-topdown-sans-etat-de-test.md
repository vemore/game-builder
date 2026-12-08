# GB-081 — topdown-2d ne publie pas son état au crochet de test

- **Type** : Dette de test · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow 5 (2026-12-08)

## Constat

Le gabarit topdown-2d n'appelle pas `setTestState` : `window.__gbtest.state().game` vaut null, et un test ne peut pas lire la position du héros en vue du dessus.

## Piste de correction

Enregistrer l'état (héros, score, vies) comme le fait platformer-2d, puis ajouter un jeu en vue du dessus à `npm run smoke`.
