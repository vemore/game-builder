# GB-054 — Aperçu de thème calculé pour une seule vue même quand le genre est dans l'autre

- **Type** : Bug · **Priorité** : Basse · **Statut** : prêt
- **Origine** : workflow tickets prêts (2026-12-07)

## Constat

ThemeCatalog met en cache une scène par thème (style/id) et choisit theme.views[0] : le thème Ferme (côté + dessus) montre la même scène côté pour un jeu en vue du dessus, avec des emplacements choisis pour la vue côté.

## Piste de correction

Calculer et mettre en cache la scène par (style, thème, vue du genre) à partir de heroViewsFor(genre).
