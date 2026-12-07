# GB-014 — Appliquer la couleur du héros aux modèles 3D

- **Type** : UX · **Priorité** : basse · **Statut** : fait
- **Origine** : constat remonté par un agent pendant le traitement de GB-001 à GB-007 (2026-12-06)

## Constat

Le paramètre de couleur du héros n'a aucun effet sur les héros glTF du gabarit `explore-3d`, car les matériaux viennent du modèle. Par ailleurs, les packs de personnages Quaternius ne sont qu'en FBX et ne sont pas indexés.

## Piste de correction

Teinter les matériaux du modèle à partir du paramètre de couleur dans le gabarit 3D. Éventuellement, convertir les packs FBX en glTF par script.

## Décisions (réponses de l'utilisateur, 2026-12-07)

- Teinter seulement le matériau principal du modèle (le plus grand, souvent les vêtements) ; peau et yeux restent intacts.
- Pas de conversion des packs FBX Quaternius.

## Avancement (fait)

- `templates/explore-3d/game/src/tint.js` : choisit le matériau couvrant le plus de triangles (groupes de géométrie pris en compte), en fait une copie par héros (le modèle chargé reste intact) ; `Hero.tintMainMaterial` la recolore avec `heroColor`, et `setColor` la met à jour en direct. Peau, yeux et accessoires gardent leur matériau.
- Pas de conversion FBX. Test : `assets-tools/test/explore3d-tint.test.mjs`. Hashes des aperçus rafraîchis (`--rehash`, rendu inchangé).
