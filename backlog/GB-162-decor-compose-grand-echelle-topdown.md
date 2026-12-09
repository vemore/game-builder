# GB-162 — Décor composé grand ramené à environ une case en vue du dessus

- **Type** : Bug / ergonomie · **Priorité** : Basse · **Statut** : prêt
- **Origine** : workflow 2026-12-09 (GB-137)

## Constat

Dans topdown-2d, les accessoires `art: true` des cartes non prairie sont mis à l'échelle sur environ une case : une maison composée de Tiny Town (48 x 48 px, 3 x 3 tuiles) apparaît aussi petite qu'un arbre ou une caisse (smoke:composites, pack kenney-tiny-town).

## Piste de correction

Tenir compte de la taille d'origine de l'image du décor (échelle selon le rapport à la taille de tuile du pack, ou emplacement landmark plus grand) pour que les bâtiments composés gardent une échelle crédible face au héros.
