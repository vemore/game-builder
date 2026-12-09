# GB-136 — Personnages faits de parties séparées à assembler

- **Type** : Contenu · **Priorité** : Basse · **Statut** : fait
- **Origine** : relecture de GB-100, 2026-12-09

## Constat

Shape Characters et Monster Builder fournissent des morceaux (corps, tête, yeux) à placer, pas des éléments découpables dans une planche.

## Piste de correction

Autre mode d'assemblage que GB-100 : composition de parties choisies et placées, avec cohérence des couleurs.

## Réalisation

Fait (2026-12-09), avec GB-137 (même mécanisme de recettes) :

- Nouveau mode d'assemblage par **recettes** (`packages/shared/src/composite-recipes.ts`, module feuille ; fichiers `assets-tools/recipes/<pack>.json`, option `--recipes` de `index.mjs`) : une recette `character` liste des couches (fichiers PNG du pack, ordre de dessin, ancres `pin` / `at` en fractions + décalage en pixels, `flipX`) et des variantes de couleur. Les jetons de couleur (`{c}` pour Monster Builder, `{b}` et `{h}` pour Shape Characters, dont les mains jaunes s'appellent `hand_yellow_*`) font que le corps, les membres, les oreilles, cornes et mains d'un personnage ont toujours la même couleur : la cohérence est garantie par construction, pas par le jugement d'un modèle. Les yeux, nez et bouches sont neutres (jetons `eye`, `nose`, `mouth` modifiables par variante : un monstre brun reçoit des yeux clairs pour rester lisible).
- `assembleLayers` (`apps/server/src/assets/compose-image.ts`) : mélange alpha « over » dans l'ordre, décalages négatifs, rognage commun avec `assembleComposite`.
- Indexeur : `loadRecipeFiles` / `assemblePack` (`assets-tools/src/lib/composites.mjs`) ; les recettes sont assemblées avant les éléments de la planche, vont dans `_composed/`, le manifeste (tag `composed`), `composites.json` et `heroes.json` (héros de face), donc dans les emplacements de thème, le sélecteur de héros et `search_assets`, sans autre changement côté serveur.
- Recettes livrées : Monster Builder (4 modèles x 6 couleurs : carré, cyclope, rond, œuf), Shape Characters (4 corps x 6 couleurs : carré, rond, bloc arrondi, losange, chacun avec son visage et ses mains). Rôles `hero` et `enemy`.
- Vérifié : `composite-recipes.test.ts` (schéma, `placeLayers`, cohérence des couleurs sur les recettes committées), `compose-layers.test.ts`, `composite-recipes-real.test.ts` (contre le pack installé), `assets-tools/test/recipes-index.test.mjs` (indexeur complet sur un pack factice) ; captures `npm run smoke:composites` (script généralisé : héros, décor et ennemi composés, style selon le pack) regardées : le sélecteur de héros montre les monstres et les formes par couleur, le jeu en vue du dessus joue avec un monstre composé en héros et un autre en ennemi sans erreur console. Aucun appel de modèle.

Limites : un seul visage et une seule pose de mains par modèle de Shape Characters (le reste des visages et des mains reste de la matière pour de nouveaux modèles) ; les personnages sont immobiles (pas d'animation de marche).
