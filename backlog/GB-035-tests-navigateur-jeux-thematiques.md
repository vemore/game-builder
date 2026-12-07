# GB-035 — Tests navigateur manquants : partie thématique réelle et vérifications GB-022-E

- **Type** : Test · **Priorité** : moyenne · **Statut** : fait
- **Origine** : workflow GB-022 (2026-12-07)

## Constat

Aucun test automatique ne démarre le platformer avec un assets.json thématique dans un navigateur (animations ennemi et pièce via gb-anim : seulement des tests Node d'assets.js et des tests serveur). Par ailleurs, des vérifications de GB-022 étape E n'ont pas été faites dans Chrome : chemin « Autre idée » depuis l'étape genre, badge de proposition de l'IA, note « le compagnon se repose » (quota en pause), `prefers-reduced-motion`, tour de dessin après génération d'un thème inventé, comptes de thèmes cartoon et hand-drawn en plateforme.

## Piste de correction

Ajouter un scénario Playwright (tools/previews ou test de fumée dédié) qui génère un projet thématique, vérifie l'absence d'erreur console et la création de `anim_enemy` ; faire une passe Chrome dédiée pour les points ci-dessus. Question : où héberger ce test (CI, local seulement) ?

## Décisions (réponses de l'utilisateur, 2026-12-07)

- Test Playwright de fumée, en local seulement (pas de CI) : génère un projet à thème, vérifie l'absence d'erreur console et la présence des emplacements animés, en s'appuyant sur le crochet de test de GB-042.

## Avancement (2026-12-07)

Fait, dans le périmètre des décisions : `npm run smoke` (`tools/smoke/smoke.mjs`, local seulement, pas de CI) démarre son propre serveur sur un dossier temporaire avec le crochet GB-042, génère un projet plateforme au thème `grassland`, vérifie les emplacements animés dans `assets.json`, la création et la lecture de `anim_enemy` et `anim_coin` dans le jeu, le déplacement du héros touches maintenues, l'absence d'erreur console / page / requête, et rejoue la même vérification via `/play/<id>?gbtest=1` (iframe cross-origin). Documenté dans CLAUDE.md et `docs/CONTRACTS.md` section J. Les vérifications manuelles de GB-022 étape E listées dans le constat (chemin « Autre idée », badge IA, note quota, `prefers-reduced-motion`, tour de dessin, comptes de thèmes) restent à faire par les testeurs Chrome, qui peuvent désormais s'appuyer sur le crochet.
