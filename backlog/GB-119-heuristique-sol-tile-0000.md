# GB-119 — Heuristique de sol : tile_0000 favorisé par CENTER_WORDS

- **Type** : Dette · **Priorité** : Basse · **Statut** : prêt
- **Origine** : workflow 2026-12-09 (GB-092)

## Constat

Dans `ground-tiles.ts`, `CENTER_WORDS` contient `0000` : la première tuile numérotée d'un pack est préférée comme sol, même quand le pack n'est pas fait de terrain (Pixel Shmup : tile_0000 est une balle, cause de GB-092). Les packs non curatés à l'œil gardent ce risque.

## Piste de correction

Retirer `0000` de `CENTER_WORDS`, ou exiger que le pack soit classé tileset en vue du dessus, ou curater chaque pack qui sert un thème en vue du dessus.
