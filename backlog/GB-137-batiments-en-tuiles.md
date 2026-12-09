# GB-137 — Bâtiments faits de tuiles à disposer

- **Type** : Contenu · **Priorité** : Basse · **Statut** : fait
- **Origine** : relecture de GB-100, 2026-12-09

## Constat

Les bâtiments de plusieurs packs sont des tuiles à disposer en grille (murs, toit, porte), pas des blocs fixes.

## Piste de correction

Décrire des gabarits de bâtiments (largeur, hauteur, tuiles par position) et les exposer comme éléments composés `decor`.

## Réalisation

Fait (2026-12-09), avec GB-136 (même mécanisme de recettes, voir ce ticket pour le format) :

- Recette `building` (`packages/shared/src/composite-recipes.ts`) : une planche (`path`, `cell`, `pitch`, `sha256`, annulée avec un avertissement si la planche installée change), des styles (`roofTop`, `roofBottom`, `gable`, `chimney`, `wall`, `window`, `door`, tuiles en `[colonne, ligne]`) et des tailles (`w` impair, `h`, au plus 64 tuiles). `buildingGrid` pose deux rangées de toit (pignon au milieu de la rangée basse, cheminée en haut), puis `h - 2` rangées de mur : porte au milieu du rez-de-chaussée, fenêtres alignées d'un étage à l'autre, symétrie. Un élément par style et par taille (`house-blue-5x4`), assemblé comme un élément de planche (`parts`).
- Livré : `assets-tools/recipes/kenney-tiny-town.json`, maison à toit bleu (mur brun) et à toit rouge (mur gris) en 3 x 3, 5 x 3, 5 x 4 et 7 x 4, rôle `decor`, `ownTheme`. Les tailles d'un style partagent un groupe : les emplacements de thème prennent une maison par style (la plus petite) et les autres tailles restent trouvables par `search_assets` (tags `building`, `house`, `w5`, `h4`).
- Les recettes passent avant les éléments de la planche dans l'index (une maison est un meilleur premier choix de décor qu'un arbre).
- Vérifié : tests unitaires de `buildingGrid` / `expandBuilding` et du refus des largeurs paires, test de l'indexeur sur un pack factice (`recipes-index.test.mjs`), test contre le vrai pack (`composite-recipes-real.test.ts` : planche, tailles), captures de la planche des maisons regardées (toits, pignon, cheminée, fenêtres, porte) et capture d'un jeu en vue du dessus avec une maison composée comme décor.

Limites : seul Tiny Town est décrit (les bâtiments de RPG Urban sont des façades de vue du dessus avec des tuiles très variées, qui demandent un autre gabarit) ; dans le jeu en vue du dessus le décor est ramené à environ une case, une maison apparaît donc petite (mise à l'échelle des décors, hors sujet ici).
