# GB-090 — Les fichiers de test du serveur ne sont pas vérifiés par `npm run typecheck`

- **Type** : Dette · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow 6 (2026-12-08)

## Constat

Le `tsconfig` du serveur ne couvre que `src`. `custom-idea.test.ts` contient déjà des erreurs de type (fonction `post`, vers la ligne 113).

## Piste de correction

Ajouter un `tsconfig` de test au typecheck et corriger les erreurs.

## Réalisé (2026-12-08)

`apps/server/tsconfig.test.json` ajouté et lancé par `npm run typecheck` ; environ 80 erreurs de types corrigées dans 8 fichiers de test. Vérifié par `npm run typecheck`.
