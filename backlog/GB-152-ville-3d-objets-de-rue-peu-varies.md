# GB-152 — Ville 3D : objets de rue surtout parasols et arbres, peu de feux, cônes ou bennes

- **Type** : Contenu · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow 2026-12-09 (GB-134)

## Constat

Après GB-134, les îlots de la ville sont remplis, mais les trois emplacements prop sont pris dans des packs différents (commercial : parasol, suburban : arbre, roads : feu) et le tirage donne surtout parasols et arbres près du départ. Les objets typiques de la rue (feux, cônes, bennes de city-kit-roads) sont rares.

## Piste de correction

Donner plus de poids aux accessoires du pack roads en layout streets (plusieurs emplacements prop depuis un même pack, ou pondération par pack), ou retirer le parasol de PACK_MODEL_ITEMS du thème city.

## Résolution

Fait. `pickThemeModelSlots` (`apps/server/src/assets/theme-models.ts`) : dans un monde `streets`, quand le kit `kenney-city-kit-roads` fait partie des packs du thème, les emplacements `prop` se remplissent d'abord depuis ce kit (plusieurs emplacements du même pack, au lieu d'un pack différent par emplacement). Dans `PACK_MODEL_ITEMS`, l'ordre du kit roads devient feu, cône, benne, lampadaire, barrière. Les autres mondes, et les thèmes sans le kit roads, gardent l'ancien tirage. Résultat vérifié sur la vraie bibliothèque : ville = feu, cône, benne (cartoon et low-poly) ; bourg et zone industrielle inchangés (pas de kit roads). Test ajouté dans `theme-models.test.ts`. Capture `smoke:3d-themes` de la ville regardée : un cône de chantier au carrefour de départ à la place d'un parasol. Le parasol et les arbres du kit suburban ne sont plus tirés pour la ville (ils restent dans la table pour les autres cas).
