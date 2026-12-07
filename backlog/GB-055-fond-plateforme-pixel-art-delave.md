# GB-055 — Fond du platformer pixel art délavé (collines peu contrastées, bandes de 8 px)

- **Type** : UX · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow tickets prêts (2026-12-07)

## Constat

Dans le gabarit platformer-2d en style pixel art, drawHills mélange et éclaircit les couleurs du ciel et du sol. Avec les couleurs par défaut (#8fd3ff, #5cc15a) les collines sont d'un bleu-vert pâle sur un dégradé de ciel très pâle. La crête en escalier de 8 px donne des bandes horizontales ; un testeur navigateur y a vu des couleurs délavées et des traînées bleu pâle. Touche tous les jeux platformer pixel art, thématiques ou non.

## Piste de correction

Contraster davantage les collines (mélange plus saturé ou plus sombre), limiter l'éclaircissement du ciel en pixel art, éventuellement dériver la palette du thème. Vérifier à l'œil dans les trois styles.

## Questions ouvertes

- Quelle palette cible ? Dériver du thème ou rester fixe ?

## Décisions (réponses de l'utilisateur, 2026-12-07)

- Le fond (ciel, collines) prend la palette du thème choisi, avec plus de contraste. Vérifier à l'œil dans les trois styles 2D.

## Avancement (2026-12-07)

Fait. Le fond du platformer prend la palette du thème : `THEME_PALETTES` (ciel et sol par thème, `packages/shared/src/theme-palettes.ts`) est écrit dans `skyColor` / `groundColor` à la génération (champ `themeColors` de `template.json`, `computeThemeValues`). Les couleurs viennent d'un module sans dépendance, `templates/platformer-2d/game/src/palette.js` (`backdropColors`) : les collines sont plus saturées (mélange plus proche du sol) et toujours séparées du ciel par une différence de luminosité minimale (0,09 et 0,2), l'horizon du ciel est moins éclairci (0,18 en pixel art, 0,3 sinon, contre 0,45) et la crête pixel art est quantifiée par 4 px au lieu de 8. Vérifié à l'œil sur les rendus des trois styles (previews re-enregistrés avec la bibliothèque déployée). Tests : `assets-tools/test/platformer-backdrop.test.mjs` (contraste pour les trois styles et les 20 palettes), `theme-palettes.test.ts`, `themes.test.ts`.

## Correctif après test navigateur (2026-12-07)

Constat du testeur : en pixel art + Espace, le ciel montrait quelques larges bandes horizontales violet sombre en haut. Cause : un dégradé sur une couleur sombre n'a que peu de niveaux 8 bits, donc des paliers plats très larges. Correctif : le ciel est dessiné avec un tramage ordonné (Bayer 4x4, `skyPixels` dans `palette.js`), sur une texture de 480x280 affichée en double, ce qui répartit les paliers. Test : `platformer-backdrop.test.mjs` (pas de bande plate large sur le ciel Espace). Les 10 previews de plateforme sont ré-enregistrés.
