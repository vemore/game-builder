# GB-127 — Nouveaux genres par vue : course de côté, labyrinthe, tir en vue du dessus

- **Type** : Fonctionnel · **Priorité** : Basse · **Statut** : prêt
- **Origine** : workflow 2026-12-09 (GB-110)

## Constat

La décision de GB-110 prévoyait, par vue : plateforme et course de côté (2D de côté), aventure, labyrinthe et tir (2D vue du dessus). Ces genres n'existent pas : il n'y a ni course de côté, ni labyrinthe, ni tir en vue du dessus. Chaque vue ne propose que son genre propre (plateforme, aventure, exploration 3D) plus l'arcade et « Autre idée ».

## Piste de correction

Pour chaque nouveau genre : un gabarit dans `templates/<id>/` (avec `locales/*.json`, `npm run i18n:templates`), des aperçus enregistrés (`npm run previews:record`), des héros indexés pour la vue concernée, les clés i18n de l'assistant et les mises à jour de SPEC.md et CONTRACTS.md. Les vues du genre se déclarent dans `packages/shared/src/views.ts`. À découper en un ticket par genre si le travail est trop gros.
