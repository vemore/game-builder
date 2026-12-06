# GB-014 — Appliquer la couleur du héros aux modèles 3D

- **Type** : UX · **Priorité** : basse · **Statut** : à affiner
- **Origine** : constat remonté par un agent pendant le traitement de GB-001 à GB-007 (2026-12-06)

## Constat

Le paramètre de couleur du héros n'a aucun effet sur les héros glTF du gabarit `explore-3d`, car les matériaux viennent du modèle. Par ailleurs, les packs de personnages Quaternius ne sont qu'en FBX et ne sont pas indexés.

## Piste de correction

Teinter les matériaux du modèle à partir du paramètre de couleur dans le gabarit 3D. Éventuellement, convertir les packs FBX en glTF par script.
