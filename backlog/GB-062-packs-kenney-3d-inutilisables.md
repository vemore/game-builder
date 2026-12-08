# GB-062 — 4 packs Kenney 3D toujours classés inutilisables

- **Type** : Dette · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow workflow 4 (2026-12-07)

## Constat

Après le retrait des packs Quaternius, /api/packs liste encore 4 packs inutilisables, tous Kenney 3D : kenney-animated-characters-3, kenney-block-pack, kenney-skyboxes-1, kenney-skyboxes-space (usable false, probablement FBX/OBJ sans GLB). Ils sont téléchargés et indexés mais jamais utilisés. Les deux premiers ont le rôle support (animated-characters-3, skyboxes-1), block-pack et skyboxes-space le rôle theme.

## Piste de correction

Vérifier les formats sur disque (data/assets/<id>). S'il existe des versions glTF/GLB sur la page OpenGameArt, les utiliser ; sinon retirer les packs de sources.json et checksums.lock.json comme pour Quaternius, ou les garder pour une éventuelle fonction ciel.

## Décision (utilisateur, 2026-12-08)

Retirer `kenney-animated-characters-3` (FBX) et `kenney-block-pack` (PNG) de sources.json et checksums.lock.json. Garder `kenney-skyboxes-1` et `kenney-skyboxes-space` (PNG) et les utiliser comme fonds de ciel des jeux 3D.

## Réalisé (2026-12-08)

Les packs inutilisables sont retirés de `sources.json` ; les skyboxes servent de ciels à explore-3d via un slot `sky` selon le thème (`packages/shared/src/skies.ts`), avec nom FR/EN pour les crédits et paramètre `useSkyImage`. Vérifié par tests et captures Playwright des jeux 3D ; en Chromium headless sans WebGL le rendu 3D n'a pas pu être revu à l'écran (API : slot et crédit « Ciel de galaxie » corrects).
