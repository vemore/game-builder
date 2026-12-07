# GB-019 — Les aperçus de style sont presque identiques

- **Type** : UX · **Priorité** : moyenne · **Statut** : fait
- **Origine** : tests réels du 2026-12-06 (Chrome, conteneur déployé)

## Constat

Test réel dans Chrome (2026-12-06), étape Style d'un jeu de plateforme : les aperçus « Pixel art », « Cartoon » et « Dessin à la main » montrent presque la même image (seuls le héros et le contour des blocs changent un peu). L'enfant ne voit pas la différence entre les styles, alors que c'est le but de ces cartes (GB-001).

## Piste de correction

Accentuer les différences de rendu entre les styles dans les gabarits (palette, contours, textures, filtre pixelisé, trait crayonné), puis réenregistrer les aperçus.

## Décisions (réponses de l'utilisateur, 2026-12-07)

- Lier à GB-022 : chaque style utilise les assets de son propre pack (vrais sprites pixel, cartoon, crayonnés), et en plus un rendu propre à chaque style (filtre pixelisé, contours épais, trait tremblé).
- À faire avec ou après GB-022, puis réenregistrer les aperçus (sans texte, voir GB-017).

## Réalisation (2026-12-07)

- **Rendu propre à chaque style** (`templates/_shared/gb-style.js`, servi en `/vendor/gb-style.js`) : pixel art = filtres Phaser `Pixelate` + `Quantize` (gros pixels carrés, palette courte) ; cartoon = couleurs saturées et contrastées, contours épais (`outlineWidth`, crêtes des collines, nuages, bord de l'herbe) ; dessin à la main = déplacement par bruit renouvelé toutes les 140 ms (le trait « tremble » comme un crayon), palette délavée et grain de papier. Gabarits Phaser (`platformer-2d`, `topdown-2d`) : filtres de caméra (WebGL), HUD déplacé dans sa propre scène pour que le texte ne soit jamais flouté. `arcade-canvas` : le style suit son `theme` (`retro`, `candy`, `sketch`) par tampon de dessin réduit en `image-rendering: pixelated`, filtre CSS de saturation, ou filtre SVG `feTurbulence` + `feDisplacementMap` avec une couche papier ; les styles cartoon et dessin à la main posent aussi un fond clair. Les styles 3D gardent leurs matériaux (low-poly à facettes, cartoon-3d « toon ») : aucun filtre.
- **Chaque style utilise ses propres packs** : les clips sont enregistrés avec un thème et un héros des packs du style (Kenney pixel, Kenney cartoon, Kenney scribble ; le personnage scribble n'est pas dans l'index des héros, le recorder le téléverse). Les ennemis et pièces viennent du thème (GB-022 E) quand le pack en a.
- Aperçus réenregistrés avec `npm run previews:record -- --assets ~/docker/game-builder/data/assets` (voir GB-017).
- Limites : les packs scribble n'ont ni ennemis ni pièces ni héros animé ; le style 3D cartoon-3d n'a pas de contour (pas de filtre en 3D) ; les filtres demandent WebGL (sans WebGL le dessin procédural reste tel quel).
