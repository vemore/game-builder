# GB-121 — Pièces et gemmes : la zone de ramassage ne suit pas l'image visible

- **Type** : Amélioration · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow 2026-12-09 (GB-104)

## Constat

Les gabarits plateforme et vue du dessus dimensionnent le corps arcade d'après le cadre entier fois l'échelle, pas d'après les pixels visibles. Une pièce dessinée au milieu d'une grande tuile a une zone de ramassage plus grande que ce qui est dessiné. GB-104 rend cela un peu plus visible, puisque l'échelle suit maintenant l'objet dessiné.

## Piste de correction

Dans `fitPickup` ou juste après, régler `body.setSize` et `body.setOffset` d'après `contentBounds`, avec une taille minimale pour rester indulgent.

## Réalisation

`fitPickup` (`templates/_shared/gb-anim.js`) appelle maintenant `fitPickupBody` : `body.setSize` / `setOffset` d'après `contentBounds` (même boîte que l'échelle), côté minimal de 0,8 fois la taille nominale, jamais plus grand que le cadre. Vaut pour les pièces (plateforme, course) et les gemmes (vue du dessus, labyrinthe, tir). Test unitaire dans `assets-tools/test/gb-anim.test.mjs`, doc dans CONTRACTS (Size of pickups). Vérifié par `npm run smoke` limité aux jeux 2D (`GB_SMOKE_GAMES`), plusieurs passages verts.
