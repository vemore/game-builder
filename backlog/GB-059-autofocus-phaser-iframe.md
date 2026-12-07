# GB-059 — Phaser autoFocus appelle window.focus() dans l'iframe du studio

- **Type** : Bug · **Priorité** : Basse · **Statut** : prêt
- **Origine** : workflow workflow 4 (2026-12-07)

## Constat

Ouvrir /play/<id> (ou le studio) journalise « Permissions policy violation: focus-without-user-activation is not allowed in this document », même après GB-016. Phaser 4 appelle lui-même window.focus() (VisibilityHandler, gestionnaires souris/tactile) car autoFocus vaut true par défaut. Le test de fumée (tools/smoke/smoke.mjs) ignore ce message via KNOWN_NOISE.

## Piste de correction

Mettre autoFocus: false dans la config Phaser.Game de templates/platformer-2d/game/src/main.js et templates/topdown-2d/game/src/main.js (un clic dans l'iframe la focalise déjà), vérifier que le clavier marche dans l'iframe du studio, retirer l'entrée KNOWN_NOISE de tools/smoke/smoke.mjs et relancer previews:check (rehash si le rendu est inchangé).
