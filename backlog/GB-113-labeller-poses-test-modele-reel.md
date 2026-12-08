# GB-113 — Pas de script manuel pour tester le labeller de poses avec un vrai modèle

- **Type** : Dette de test · **Priorité** : Basse · **Statut** : prêt
- **Origine** : workflow 2026-12-08

## Constat

Les tests de la marche étiquetée ne couvrent que `applyPoses` et le parsing avec un faux modèle ; le comportement dépend du modèle de production (Sonnet avec le jeton, Opus en local), ce qui a masqué le bug de GB-078.

## Piste de correction

Un script manuel dans `tools/` qui interroge `GB_AGENT_MODEL` sur les planches de fixtures et affiche la réponse, à lancer après tout changement de prompt de sheet-poses.
