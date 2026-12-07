# GB-054 — Aperçu de thème calculé pour une seule vue même quand le genre est dans l'autre

- **Type** : Bug · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow tickets prêts (2026-12-07)

## Constat

ThemeCatalog met en cache une scène par thème (style/id) et choisit theme.views[0] : le thème Ferme (côté + dessus) montre la même scène côté pour un jeu en vue du dessus, avec des emplacements choisis pour la vue côté.

## Piste de correction

Calculer et mettre en cache la scène par (style, thème, vue du genre) à partir de heroViewsFor(genre).

## Avancement

Fait (workflow du 2026-12-07). La scène d'une carte de thème dépend maintenant du genre : `themeLayoutFor(genre, theme.views)` (shared) donne `side` (plateforme), `topdown` (aventure vue du dessus) ou `arcade` ; `ThemePreview.layout` le porte, `ThemeCatalog` met en cache une scène par (style, thème, layout) et par version de l'index, et `buildThemePreview` prend héros, ennemi et objets dans la vue demandée. Le thème Ferme (côté + dessus) montre donc un héros de profil pour une plateforme et un héros vu du dessus pour une aventure vue du dessus. `ThemeScene` dessine selon `preview.layout` (bande de sol, sol entier, ou mur de briques + balle + raquette pour l'arcade) ; les données sans `layout` retombent sur les vues du thème. Tests : `theme-catalog.test.ts` (cache par vue, scènes par genre), `ThemeStep.test.tsx` (dessin par layout), shared.
