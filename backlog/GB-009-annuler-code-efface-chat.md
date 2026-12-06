# GB-009 — Annuler une modification de code efface la conversation

- **Type** : UX · **Priorité** : basse · **Statut** : à affiner
- **Origine** : constat remonté par un agent pendant le traitement de GB-001 à GB-007 (2026-12-06)

## Constat

`StudioPage.onRestore` appelle `chat.clear()`. Le bouton « Annuler ce changement » de la vue « Voir le code expliqué » (GB-006) passe par cette restauration, donc la conversation disparaît après une simple annulation.

## Piste de correction

Ajouter à `onRestore` une option qui garde les messages, ou une annulation dédiée aux étapes de code. Vérifier la cohérence avec la conversation enregistrée de GB-005.
