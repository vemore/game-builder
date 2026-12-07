# GB-009 — Annuler une modification de code efface la conversation

- **Type** : UX · **Priorité** : basse · **Statut** : fait
- **Origine** : constat remonté par un agent pendant le traitement de GB-001 à GB-007 (2026-12-06)

## Constat

`StudioPage.onRestore` appelle `chat.clear()`. Le bouton « Annuler ce changement » de la vue « Voir le code expliqué » (GB-006) passe par cette restauration, donc la conversation disparaît après une simple annulation.

## Piste de correction

Ajouter à `onRestore` une option qui garde les messages, ou une annulation dédiée aux étapes de code. Vérifier la cohérence avec la conversation enregistrée de GB-005.

## Décisions (réponses de l'utilisateur, 2026-12-07)

- L'annulation d'une étape de code garde la conversation et y ajoute un message « Changement annulé : <titre de l'étape> », pour que le compagnon sache que l'étape a été retirée (y compris dans la conversation enregistrée de GB-005).

## Réalisation

La conversation n'était déjà plus effacée (GB-005). `POST .../restore` accepte `{ undoStepId }` : le serveur ajoute « Changement annulé : <titre> » à la conversation enregistrée (et le chat l'affiche). L'annulation de la vue code l'utilise.
