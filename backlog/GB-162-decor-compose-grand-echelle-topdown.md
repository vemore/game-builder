# GB-162 — Décor composé grand ramené à environ une case en vue du dessus

- **Type** : Bug / ergonomie · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow 2026-12-09 (GB-137)

## Constat

Dans topdown-2d, les accessoires `art: true` des cartes non prairie sont mis à l'échelle sur environ une case : une maison composée de Tiny Town (48 x 48 px, 3 x 3 tuiles) apparaît aussi petite qu'un arbre ou une caisse (smoke:composites, pack kenney-tiny-town).

## Piste de correction

Tenir compte de la taille d'origine de l'image du décor (échelle selon le rapport à la taille de tuile du pack, ou emplacement landmark plus grand) pour que les bâtiments composés gardent une échelle crédible face au héros.

## Résolution

Fait. Gabarit `topdown-2d` (`GameScene.sceneryScale`) : quand le thème a une tuile de sol (`art_ground`, un côté = une case de carte), un décor `art` est mis à l'échelle de sa taille d'origine rapportée à ce côté, en cases de `TILE` px sur son plus grand côté, bornées entre 0,75 et 2,5 cases ; sans tuile de sol, l'ancien ajustement (environ une case) reste. S'applique aux accessoires solides et au décor de sol. La zone solide d'un grand décor suit sa taille (80 % de la largeur, pied bas de 14 à 30 px). Vérifié : `smoke:composites --packs kenney-tiny-town` (la maison 3 x 3 est nettement plus grande que les arbres et le héros) et `smoke:topdown-themes` (city, desert, dungeon, pixel-art) : captures regardées, les décors d'une tuile gardent environ la même taille. Limite : si le sol et le décor viennent de packs de résolutions différentes, l'échelle relative reste approximative.
