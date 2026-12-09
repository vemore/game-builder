# GB-131 — Peu de thèmes 3D en style low-poly

- **Type** : Contenu · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow 2026-12-09 (GB-117, GB-118)

## Constat

Seuls castle, forest, scifi et town ont un thème 3D low-poly : pour les autres thèmes, le style low-poly donne un monde d'apparence vide. La ville low-poly montre des bâtiments gris non texturés et un premier plan clairsemé.

## Piste de correction

Classer davantage de packs low-poly par thème, ou autoriser les packs cartoon-3d sous low-poly avec ombrage plat.

## Réalisation

`buildThemes` (`packages/shared/src/themes.ts`) : un pack 3D cartoon-3d (kits Kenney) participe aussi aux thèmes `low-poly` de ses identifiants de thème, classé après les packs low-poly natifs (Quaternius), qui restent `mainPack` quand ils existent (`castle`, `forest`, `scifi`, `town`). Les `styles` du pack ne changent pas, donc la compatibilité entre packs est inchangée. Sur la bibliothèque de test, les thèmes low-poly passent de 4 à 17 (40 -> 53 thèmes au total) ; les mondes low-poly de ville, industrie, hiver, pirates et océan, vérifiés par `smoke:3d-themes` (explore-3d et race-3d, sans erreur) et par lecture des captures, ont du décor réel au lieu de bâtiments gris primitifs. Tests : `packages/shared/test/themes.test.ts` (nouveau cas GB-131, cas GB-028 mis à jour). Docs : CONTRACTS (Themes). Les thèmes se mettent à jour au prochain `index.mjs` (démarrage du conteneur). Limite : pas d'ombrage plat imposé aux modèles Kenney (ils sont déjà à facettes).
