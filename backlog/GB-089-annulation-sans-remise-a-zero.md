# GB-089 — Tour arrêté pendant une exception : des fichiers de l'IA peuvent rester

- **Type** : Bug · **Priorité** : Moyenne · **Statut** : fait
- **Origine** : workflow 6 (2026-12-08)

## Constat

Dans `ChatService.run()`, si `attempt()` lève une exception alors que le signal est déjà annulé, le `catch` termine le tour sans `discardChanges` : des modifications non validées peuvent rester dans le dossier du jeu. Constat de relecture, non reproduit.

## Piste de correction

Annuler aussi les changements dans cette branche quand le tour était `running`, avec un test.

## Réalisé (2026-12-08)

Quand un tour est arrêté puis lève une exception, `ChatService.run()` appelle `discardChanges`. Vérifié par un nouveau test qui échoue sans le correctif ; en navigateur seul l'arrêt manuel d'un tour a été vérifié (dossier propre).
