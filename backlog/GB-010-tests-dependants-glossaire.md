# GB-010 — Tests de composants dépendants du texte du glossaire

- **Type** : Dette · **Priorité** : basse · **Statut** : fait
- **Origine** : constat remonté par un agent pendant le traitement de GB-001 à GB-007 (2026-12-06)

## Constat

Des tests comme `Wizard.test.tsx` cherchent des titres par leur texte français complet. Depuis que les mots du glossaire sont des liens, toute modification d'un terme ou de son motif peut casser ces requêtes.

## Piste de correction

Chercher par rôle ou par `data-testid`, ou utiliser l'aide `test/glossary.ts` pour vérifier les mots liés.

## Décisions (réponses de l'utilisateur, 2026-12-07)

- Pas de question ouverte : remplacer les requêtes par texte complet par des requêtes par rôle ou `data-testid`, et utiliser `test/glossary.ts` là où le texte lié compte.

## Avancement

Le texte français complet des requêtes qui contenaient des mots du glossaire (titre du Wizard, textes de l'étape héros) est remplacé par les chaînes i18n (`i18n.t`), donc indépendant des termes et des liens. Les autres requêtes (rôle/nom) ne contenaient pas de mot du glossaire (vérifié par script).
