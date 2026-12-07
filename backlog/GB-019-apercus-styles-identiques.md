# GB-019 — Les aperçus de style sont presque identiques

- **Type** : UX · **Priorité** : moyenne · **Statut** : prêt
- **Origine** : tests réels du 2026-12-06 (Chrome, conteneur déployé)

## Constat

Test réel dans Chrome (2026-12-06), étape Style d'un jeu de plateforme : les aperçus « Pixel art », « Cartoon » et « Dessin à la main » montrent presque la même image (seuls le héros et le contour des blocs changent un peu). L'enfant ne voit pas la différence entre les styles, alors que c'est le but de ces cartes (GB-001).

## Piste de correction

Accentuer les différences de rendu entre les styles dans les gabarits (palette, contours, textures, filtre pixelisé, trait crayonné), puis réenregistrer les aperçus.

## Décisions (réponses de l'utilisateur, 2026-12-07)

- Lier à GB-022 : chaque style utilise les assets de son propre pack (vrais sprites pixel, cartoon, crayonnés), et en plus un rendu propre à chaque style (filtre pixelisé, contours épais, trait tremblé).
- À faire avec ou après GB-022, puis réenregistrer les aperçus (sans texte, voir GB-017).
