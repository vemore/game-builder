# GB-037 — Le style cartoon-3d n'a ni contour ni effet toon en 3D

- **Type** : Amélioration · **Priorité** : basse · **Statut** : prêt
- **Origine** : workflow GB-022 (2026-12-07)

## Constat

Low-poly et cartoon-3d ne diffèrent que par leurs matériaux (facettes plates ou ombrage toon lisse). Les clips cartoon-3d ressemblent au low-poly ; GB-019 demandait des contours épais et un rendu marqué, qui n'existent qu'en 2D.

## Piste de correction

Contour par coque inversée (maillage en faces arrière légèrement agrandi) ou passe d'arêtes pour cartoon-3d dans templates/explore-3d (materials.js), éventuellement bandes de couleur pour low-poly ; puis ré-enregistrer les clips style-*-3d.

## Décisions (réponses de l'utilisateur, 2026-12-07)

- Contour par coque inversée et rendu par bandes de couleur (toon) pour cartoon-3d dans explore-3d (et les autres gabarits 3D), puis réenregistrer les clips 3D. À faire avec GB-029.
