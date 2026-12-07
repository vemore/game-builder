# GB-042 — Test réel des touches maintenues dans l'iframe du studio non automatisable

- **Type** : Dette · **Priorité** : basse · **Statut** : fait
- **Origine** : workflow GB-022 (2026-12-07)

## Constat

Les frappes de l'automatisation Chrome (touche, répétition) ne déplacent pas le héros dans l'iframe sandboxée : les événements sont trop courts pour être vus par la lecture d'entrée à chaque image. Le mouvement n'a pu être vérifié que sur /games/<id>/index.html avec des événements simulés. Voir aussi GB-016 (focus de l'iframe).

## Piste de correction

Ajouter un point d'entrée de test (message postMessage « input » du studio) ou une touche maintenue persistante pour que la QA vérifie les entrées dans l'iframe. Question : acceptable d'exposer ce hook en production ?

## Complément (workflow tickets prêts, 2026-12-07)

Le testeur navigateur ne peut pas piloter le jeu dans l'iframe cross-origin (/play et aperçu du studio) : touches synthétiques et dispatch JS ne bougent pas le héros. Piste : crochet de test (postMessage d'entrée ou paramètre de requête de debug simulant des touches maintenues) ou vérification via l'état du jeu.

## Décisions (réponses de l'utilisateur, 2026-12-07)

- Crochet de test : un paramètre `?gbtest=1` simule des touches maintenues (postMessage du studio ou API de test) et expose l'état du jeu. Il n'est actif que si une variable d'environnement est posée, et coupé en production par défaut. Le documenter dans CLAUDE.md pour les testeurs.

## Avancement (2026-12-07)

Fait. Crochet de test `?gbtest=1` : `templates/_shared/gb-test.js`, chargé par `gb-bridge.js`, servi en `/vendor/gb-test.js` seulement si le serveur a `GB_TEST_HOOK=1` (absent par défaut, absent du conteneur déployé : 404). Il simule des touches maintenues (`window.__gbtest.hold/release/setKeys`, ou postMessage `gbtest:keys` du studio) et expose l'état du jeu (`state()` : héros, score, événements, erreurs, animations Phaser). Côté studio, `?gbtest=1` sur l'URL du studio ou de `/play/<id>` passe le paramètre à l'iframe et installe `window.__gbtest` (hold, release, `await state()`), ce qui permet à un testeur Chrome de piloter le jeu dans l'iframe cross-origin. Documenté dans CLAUDE.md et `docs/CONTRACTS.md` section J. Tests : `apps/server/test/test-hook.test.ts`, `apps/web/src/utils/test-hook.test.tsx`. Seul le gabarit plateforme enregistre un état de jeu (`setTestState`) ; les autres gabarits donnent les touches, les événements, les canvas et les erreurs.
