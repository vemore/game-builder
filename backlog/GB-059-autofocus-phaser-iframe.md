# GB-059 — Phaser autoFocus appelle window.focus() dans l'iframe du studio

- **Type** : Bug · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow workflow 4 (2026-12-07)

## Constat

Ouvrir /play/<id> (ou le studio) journalise « Permissions policy violation: focus-without-user-activation is not allowed in this document », même après GB-016. Phaser 4 appelle lui-même window.focus() (VisibilityHandler, gestionnaires souris/tactile) car autoFocus vaut true par défaut. Le test de fumée (tools/smoke/smoke.mjs) ignore ce message via KNOWN_NOISE.

## Piste de correction

Mettre autoFocus: false dans la config Phaser.Game de templates/platformer-2d/game/src/main.js et templates/topdown-2d/game/src/main.js (un clic dans l'iframe la focalise déjà), vérifier que le clavier marche dans l'iframe du studio, retirer l'entrée KNOWN_NOISE de tools/smoke/smoke.mjs et relancer previews:check (rehash si le rendu est inchangé).

## Réalisé

`autoFocus: false` dans les configs Phaser des gabarits platformer-2d et topdown-2d ; l'entrée KNOWN_NOISE du test de fumée est retirée. Phaser annulant `mousedown`, un clic ne focalisait plus l'iframe : un écouteur en capture (`mousedown`, `touchend`) appelle `window.focus()` dans le geste utilisateur. Vérifié : clic puis touche dans `/play/<id>` déplace le héros du platformer (x 80 -> 152), plus de message console. À la souris et au doigt (Chromium sans affichage, `/play/<id>`), le héros se déplace ensuite au clavier dans les deux gabarits, sans message. Le test de fumée échoue parfois sur son seuil de distance dans l'iframe, aussi avec les anciens gabarits : voir GB-080.
