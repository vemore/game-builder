# GB-032 — assetUrl() n'échappe pas les espaces ni les parenthèses

- **Type** : Bug · **Priorité** : basse · **Statut** : prêt
- **Origine** : workflow GB-022 (2026-12-07)

## Constat

`assetUrl()` (packages/shared/src/assets.ts) renvoie `/assets/<chemin>` sans échappement. Des images comme `Walk (1).png` donnent des URL avec espaces et parenthèses que l'IA peut coller telles quelles dans le code, alors que `animationUrl` de gb-anim.js échappe chaque segment.

## Piste de correction

Encoder chaque segment avec encodeURIComponent dans `assetUrl`, puis vérifier les jeux et gabarits qui l'appellent (resolveArtUrls, emplacements de héros). Question : impact sur les chemins déjà stockés dans assets.json ?

## Décisions (réponses de l'utilisateur, 2026-12-07)

- Pas de décision utilisateur nécessaire : piste de correction technique à appliquer (vérifiée par l'orchestrateur, 2026-12-07).
