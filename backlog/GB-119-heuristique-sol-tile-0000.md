# GB-119 — Heuristique de sol : tile_0000 favorisé par CENTER_WORDS

- **Type** : Dette · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow 2026-12-09 (GB-092)

## Constat

Dans `ground-tiles.ts`, `CENTER_WORDS` contient `0000` : la première tuile numérotée d'un pack est préférée comme sol, même quand le pack n'est pas fait de terrain (Pixel Shmup : tile_0000 est une balle, cause de GB-092). Les packs non curatés à l'œil gardent ce risque.

## Piste de correction

Retirer `0000` de `CENTER_WORDS`, ou exiger que le pack soit classé tileset en vue du dessus, ou curater chaque pack qui sert un thème en vue du dessus.

## Réalisation

`0000` retiré de `CENTER_WORDS` (`apps/server/src/assets/ground-tiles.ts`) : la première tuile numérotée d'un pack n'est plus favorisée comme sol. Un pack curaté à l'œil (`groundTiles`) reste prioritaire, et un pack avec une seule tuile de sol la garde. Test ajouté dans `apps/server/test/theme-data.test.ts` (une tuile « fill » passe devant `tile_0000`). `npm test` vert.
