# GB-163 — Bâtiments de RPG Urban (façades en tuiles) non décrits par recette

- **Type** : Contenu · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow 2026-12-09 (GB-137)

## Constat

Seul Tiny Town a des recettes de bâtiments. Les immeubles de kenney-rpg-urban-pack (vue du dessus, façades avec marquises, toits plats, escaliers) assemblent des tuiles très variées qui ne tiennent pas dans le gabarit toit/mur/porte actuel.

## Piste de correction

Ajouter un gabarit de façade (rez-de-chaussée, étages, corniche, toit plat) ou des recettes par bâtiment dans assets-tools/recipes/kenney-rpg-urban-pack.json, puis les exposer en decor.

## Résolution

Nouveau type de recette `facade` (`packages/shared/src/composite-recipes.ts`, `facadeParts`, `expandFacade`) : toit plat en 9 tuiles, puis façade découpée en bandes de pixels de la planche (corniche de 9 px, étage de 16 px, rez-de-chaussée de 35 px avec soubassement), fenêtres posées par-dessus à des colonnes alignées d'un étage à l'autre, porte au milieu. `assets-tools/recipes/kenney-rpg-urban-pack.json` : 4 styles (brique rouge et orange, fenêtres carrées ou cintrées) x 4 tailles (5 ou 7 de large, 1 ou 2 étages), exposés en `decor` (`ownTheme`, un immeuble par style pour les emplacements de thème, les autres tailles par `search_assets`). Les images assemblées ont été regardées (ressemblent aux immeubles de `Sample.png`). Le contrat `CompositeElementSchema` accepte maintenant des parties superposées pour un élément `curated` (une fenêtre sur un mur). Tests : `composite-recipes.test.ts`, `recipes-index.test.mjs`, `composite-recipes-real.test.ts` ; `npm run smoke:composites` (le décor 3 du jeu est un immeuble de 80 x 96).

Limites : pas de devanture de magasin ni d'auvent (tuiles blanches / vertes de la planche) ni d'objets de toit ; la hauteur se règle par étages entiers.
