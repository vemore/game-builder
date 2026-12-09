# GB-103 — Aucun test navigateur ne couvre la pose écrasée (GB-068)

- **Type** : Test · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow 2026-12-08

## Constat

Les tests de GB-068 vérifient seulement que le serveur écrit `hurtUrl` et que `resolveHurtUrls` le lit. Rien ne vérifie dans un vrai navigateur que `showSquashed` charge `art_enemy_hurt` et change la texture (vérifié à la main une fois).

## Piste de correction

Ajouter à `tools/smoke/smoke.mjs` un cas qui écrase un ennemi d'un jeu à thème (prairie pixel art, via `ctx.scene.touchEnemy` / `killEnemy`) et contrôle `texture.key === 'art_enemy_hurt'`.

## Réalisation

- Nouveau jeu de fumée `squashedPlatformer` (Prairie pixel art) : écrase un ennemi et vérifie la texture `art_enemy_hurt`. `window.__gbtest.phaser()` ajouté à `gb-test.js`, documenté dans CONTRACTS.md.
- Reste à voir dans le vrai Chrome : rien de particulier.
