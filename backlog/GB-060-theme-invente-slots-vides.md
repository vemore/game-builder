# GB-060 — Thème inventé : aucun slot enemy/coin/gem rempli à la génération

- **Type** : Bug · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow workflow 4 (2026-12-07)

## Constat

Avec le thème « invented », assets.json est écrit avec slots {} et les jeux affichent des graphismes procéduraux, alors que sans thème fillTaggedSlots remplit enemy/coin/gem avec des sprites Kenney. Dans project-store.ts, la condition `!custom && meta && answers.theme` est vraie pour « invented », donc fillTaggedSlots n'est pas appelé.

## Piste de correction

Traiter theme === 'invented' comme une absence de thème (appeler fillTaggedSlots) ou, si c'est voulu, le documenter dans CONTRACTS.md.

## Décision (vérifié dans CONTRACTS.md (I.7), 2026-12-08)

Clos sans changement : comportement voulu et déjà documenté. Un thème inventé n'a pas de pack, toutes les images sont dessinées par code.
