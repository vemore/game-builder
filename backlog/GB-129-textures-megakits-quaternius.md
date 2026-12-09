# GB-129 — Deux méga-kits Quaternius référencent des textures absentes à côté des glTF

- **Type** : Bug · **Priorité** : Basse · **Statut** : prêt
- **Origine** : workflow 2026-12-09 (GB-117, GB-118)

## Constat

Les packs `quaternius-fantasy-props` et `quaternius-modular-scifi` livrent des glTF dont les URI d'image n'existent pas (94 fichiers sur 94 et 179 sur 191) : les textures sont dans `Textures/`. Tout autre consommateur de ces modèles (code écrit par l'IA, aperçus de héros) reçoit des 404 sans en-têtes CORS. Les gabarits 3D contournent le problème par `fixTextureUrl` dans `templates/_shared/assets.js` (testé).

## Piste de correction

Faire placer ou lier les textures à côté des modèles par le téléchargeur ou l'indexeur, puis retirer `fixTextureUrl`.
