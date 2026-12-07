# GB-032 — assetUrl() n'échappe pas les espaces ni les parenthèses

- **Type** : Bug · **Priorité** : basse · **Statut** : fait
- **Origine** : workflow GB-022 (2026-12-07)

## Constat

`assetUrl()` (packages/shared/src/assets.ts) renvoie `/assets/<chemin>` sans échappement. Des images comme `Walk (1).png` donnent des URL avec espaces et parenthèses que l'IA peut coller telles quelles dans le code, alors que `animationUrl` de gb-anim.js échappe chaque segment.

## Piste de correction

Encoder chaque segment avec encodeURIComponent dans `assetUrl`, puis vérifier les jeux et gabarits qui l'appellent (resolveArtUrls, emplacements de héros). Question : impact sur les chemins déjà stockés dans assets.json ?

## Décisions (réponses de l'utilisateur, 2026-12-07)

- Pas de décision utilisateur nécessaire : piste de correction technique à appliquer (vérifiée par l'orchestrateur, 2026-12-07).

## Avancement (2026-12-07)

Fait. `assetUrl` encode chaque segment (`encodeAssetPath`) ; les URL de héros (`heroSlotValue`, qui ne peut importer que zod) utilisent le même échappement. Réponse à la question sur les chemins déjà stockés : les `url` brutes d'anciens projets restent valides (le serveur décode le chemin, `Walk (1).png` brut et `Walk%20(1).png` donnent le même fichier). Les `animation.frames[].path` sont des chemins bruts et le restent (gb-anim.js les échappe). Le seul code qui relisait une `url` stockée comme chemin (`spriteOfSlot` de `theme-preview.ts`) passe par `assetPathFromUrl` (décodage une seule fois, URL brute acceptée) : pas de double encodage dans l'aperçu de thème. Tests : `packages/shared/src/assets.test.ts`, `app.test.ts`, `theme-data.test.ts`.
