# GB-025 — Les jeux plateforme et vue du dessus téléchargent tout le manifest à chaque chargement

- **Type** : Performance · **Priorité** : moyenne · **Statut** : fait
- **Origine** : workflow GB-022 (2026-12-07)

## Constat

`resolveArtUrls` dans templates/*/game/src/assets.js récupère /assets/manifest.json (20 496 entrées, 7,5 Mo, 246 Ko en gzip) à chaque chargement, juste pour trouver un sprite d'ennemi, de pièce ou de gemme, dans n'importe quel pack Kenney et n'importe quel style. L'étape E arrête la recherche pour les projets avec thème ; les autres paient encore et peuvent avoir un style disparate.

## Piste de correction

Résoudre ces emplacements côté serveur à la génération (écrire assets.json) ou via un petit endpoint /api/art-slots, et retirer le fetch du manifest des jeux. Question : que faire des projets anciens sans thème ?

## Décisions (réponses de l'utilisateur, 2026-12-07)

- Résoudre les emplacements d'art côté serveur à la génération (assets.json, ou petit endpoint) et retirer des jeux le chargement du manifest entier.
- Projets anciens : aucun support, ils sont supprimés (voir GB-047).
- Exception : le projet « Combat » (`combat-9e8b`) est gardé et doit continuer à fonctionner (URL `/assets/...` et modules `/vendor/gb-*.js`).

## Avancement (2026-12-07)

Fait. Le constat restait vrai (les deux gabarits 2D téléchargeaient encore le manifest quand le projet n'avait pas de thème). `generate` résout maintenant les emplacements `enemy` / `coin` / `gem` d'un projet sans thème côté serveur (`pickTagSlots`, `apps/server/src/assets/tag-slots.ts`, mêmes critères que l'ancienne recherche : sprite Kenney de 256 px au plus portant un des tags) et les écrit dans `assets.json`. `resolveArtUrls` des gabarits `platformer-2d` et `topdown-2d` ne lit plus que `assets.json` : plus aucun fetch du manifest. `/assets/manifest.json` reste servi (outils, projet « Combat » dont le code copié l'utilise encore). Tests : `tag-slots.test.ts`, `project-store.test.ts`.
