# GB-016 — Focus bloqué dans l'iframe du studio (et 3D en navigateur sans affichage)

- **Type** : Bug · **Priorité** : basse · **Statut** : fait
- **Origine** : constat remonté par un agent pendant le traitement de GB-001 à GB-007 (2026-12-06)

## Constat

Dans Chromium sans affichage (WebGL logiciel), l'iframe sandbox du jeu dans le studio ne crée pas de contexte WebGL : les jeux 3D affichent « Ton navigateur ne peut pas afficher la 3D », et Phaser se replie sur Canvas. Le même jeu fonctionne en page seule et dans une iframe simple. Peut-être propre à cet environnement : à confirmer dans un vrai navigateur avec GPU. Par ailleurs, `templates/{platformer,topdown}-2d/game/src/input.js` appellent `window.focus()` sur `pointerdown`, ce qui déclenche « Permissions policy violation: focus-without-user-activation » dans l'iframe.

## Piste de correction

Tester le studio avec un navigateur réel ; si le problème se reproduit, examiner les attributs `sandbox`/`allow` de l'iframe. Pour le focus, ne l'appeler qu'après un vrai geste utilisateur, ou s'appuyer sur le focus de l'iframe.

## Vérification avec un vrai navigateur (2026-12-06)

Dans Chrome avec GPU, sur le conteneur déployé, un jeu `explore-3d` s'affiche correctement dans l'iframe du studio : le problème WebGL ne concerne que Chromium sans affichage (WebGL logiciel). Reste seulement l'appel à `window.focus()` sur `pointerdown`.

## Décisions (réponses de l'utilisateur, 2026-12-07)

- Le problème WebGL est propre à Chromium sans affichage : rien à faire.
- Reste à corriger : n'appeler `window.focus()` qu'après un vrai geste utilisateur, ou s'appuyer sur le focus de l'iframe, dans `templates/{platformer,topdown}-2d/game/src/input.js`.

## Avancement

Fait : les appels `window.focus()` sur `pointerdown` ont été retirés des deux `input.js` ; le clic dans l'iframe donne déjà le focus clavier.
