# GB-071 — Vue du dessus : bandes vertes de chaque côté de la carte et murs de bordure verts quel que soit le thème

- **Type** : Bug · **Priorité** : Basse · **Statut** : prêt
- **Origine** : workflow workflow 4 (2026-12-07)

## Constat

Sur /play/<id> d'un jeu en vue du dessus (Pixel art + Désert, Cartoon + Désert), les marges gauche et droite du canevas sont d'un vert vif et les murs au bord de la carte gardent la couleur d'herbe par défaut, alors que le sol est du sable : le thème paraît inachevé.

## Piste de correction

Prendre la couleur de fond de la page et du canevas dans la couleur de sol du thème (grassColor) dans le gabarit topdown-2d ou le shell de jeu, et colorer le fond de caméra et les tuiles de bordure avec grassColor ou la tuile de sol quand une palette de thème est définie.
