# GB-025 — Les jeux plateforme et vue du dessus téléchargent tout le manifest à chaque chargement

- **Type** : Performance · **Priorité** : moyenne · **Statut** : prêt
- **Origine** : workflow GB-022 (2026-12-07)

## Constat

`resolveArtUrls` dans templates/*/game/src/assets.js récupère /assets/manifest.json (20 496 entrées, 7,5 Mo, 246 Ko en gzip) à chaque chargement, juste pour trouver un sprite d'ennemi, de pièce ou de gemme, dans n'importe quel pack Kenney et n'importe quel style. L'étape E arrête la recherche pour les projets avec thème ; les autres paient encore et peuvent avoir un style disparate.

## Piste de correction

Résoudre ces emplacements côté serveur à la génération (écrire assets.json) ou via un petit endpoint /api/art-slots, et retirer le fetch du manifest des jeux. Question : que faire des projets anciens sans thème ?

## Décisions (réponses de l'utilisateur, 2026-12-07)

- Résoudre les emplacements d'art côté serveur à la génération (assets.json, ou petit endpoint) et retirer des jeux le chargement du manifest entier.
- Projets anciens : aucun support, ils sont supprimés (voir GB-047).
- Exception : le projet « Combat » (`combat-9e8b`) est gardé et doit continuer à fonctionner (URL `/assets/...` et modules `/vendor/gb-*.js`).
