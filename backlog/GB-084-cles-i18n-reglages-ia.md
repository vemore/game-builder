# GB-084 — Réglage ajouté par l'IA sans labelKey / explainKey : tout le tour est annulé

- **Type** : Bug · **Priorité** : Haute · **Statut** : fait
- **Origine** : session du 2026-12-08, projet de test « Test » (3 tours de suite annulés)

## Constat

Le compagnon ajoute un réglage avec `label` et `explain` mais sans `labelKey` ni `explainKey`. `GameConfigSchema` les exige : `game.config.json` est refusé et tout le travail du tour est annulé. Le détail de l'erreur est coupé à 300 caractères dans les journaux.

## Piste de correction

1. Avant la validation, le serveur complète dans `game.config.json` les `labelKey` / `explainKey` absents (`params:custom.<clé>.label` / `.explain`, options : `params:custom.<clé>.options.<valeur>`).
2. Dire dans `prompts/{fr,en}/system.md` que ces clés sont obligatoires.
3. Résumer les erreurs zod de façon lisible (chemin : message) au lieu de couper le JSON à 300 caractères.
