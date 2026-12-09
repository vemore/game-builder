# GB-106 — Vue du dessus : relire les sols choisis par `pickGroundSlot` pour chaque thème

- **Type** : Dette · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow 2026-12-08

## Constat

`kenney-tiny-farm` n'a que des tuiles à fond intégré (cultures, terre) ; le sol était une rangée de carottes, contourné par `groundTiles: []`. D'autres packs numérotés peuvent avoir le même défaut.

## Piste de correction

Relire visuellement le sol retenu pour chaque thème en vue du dessus et corriger au besoin (voir aussi le sol jaune du thème Espace).

## Réalisation

- Les sols des 14 combinaisons (thème, style) en vue du dessus ont été revus à l'œil : Ville (tuiles grises tile_0013 et tile_0036) et Donjon (tile_0000) curatés. La carte de thème utilise la couleur du thème (`themePalette`) quand il n'y a pas de tuile de sol. Test dans ThemeStep.test.tsx.
- Reste à voir dans le vrai Chrome : Voir les cartes de l'étape Thème dans le vrai Chrome après régénération de `packs.json`.
