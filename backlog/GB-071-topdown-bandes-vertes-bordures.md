# GB-071 — Vue du dessus : bandes vertes de chaque côté de la carte et murs de bordure verts quel que soit le thème

- **Type** : Bug · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow workflow 4 (2026-12-07)

## Constat

Sur /play/<id> d'un jeu en vue du dessus (Pixel art + Désert, Cartoon + Désert), les marges gauche et droite du canevas sont d'un vert vif et les murs au bord de la carte gardent la couleur d'herbe par défaut, alors que le sol est du sable : le thème paraît inachevé.

## Piste de correction

Prendre la couleur de fond de la page et du canevas dans la couleur de sol du thème (grassColor) dans le gabarit topdown-2d ou le shell de jeu, et colorer le fond de caméra et les tuiles de bordure avec grassColor ou la tuile de sol quand une palette de thème est définie.

## Réalisé

Le vert d'origine avait déjà disparu (GB-055/057) ; restait un écart entre les marges et le sol réel. `palette.js` : `averageColor`; `GameScene.js` : `groundColor()` (moyenne de la tuile de sol, sinon `grassColor`) et `paintBackdrop()` (fond caméra et bandes de page) ; `textures.js` : feuillage des buissons de bordure tiré de la couleur du sol. Vérifié par captures (pixel art + désert/donjon, dessin à la main + donjon, cartoon sans thème inchangé), test unitaire `averageColor`, clips `style-*-topdown` réenregistrés. Seuls les nouveaux projets en profitent.
