# GB-016 — 3D indisponible dans l'iframe du studio (navigateur sans affichage) et focus bloqué

- **Type** : Bug / investigation · **Priorité** : moyenne · **Statut** : à affiner
- **Origine** : constat remonté par un agent pendant le traitement de GB-001 à GB-007 (2026-12-06)

## Constat

Dans Chromium sans affichage (WebGL logiciel), l'iframe sandbox du jeu dans le studio ne crée pas de contexte WebGL : les jeux 3D affichent « Ton navigateur ne peut pas afficher la 3D », et Phaser se replie sur Canvas. Le même jeu fonctionne en page seule et dans une iframe simple. Peut-être propre à cet environnement : à confirmer dans un vrai navigateur avec GPU. Par ailleurs, `templates/{platformer,topdown}-2d/game/src/input.js` appellent `window.focus()` sur `pointerdown`, ce qui déclenche « Permissions policy violation: focus-without-user-activation » dans l'iframe.

## Piste de correction

Tester le studio avec un navigateur réel ; si le problème se reproduit, examiner les attributs `sandbox`/`allow` de l'iframe. Pour le focus, ne l'appeler qu'après un vrai geste utilisateur, ou s'appuyer sur le focus de l'iframe.
