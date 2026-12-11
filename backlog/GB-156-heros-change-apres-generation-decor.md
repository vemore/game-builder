# GB-156 — Le changement de héros après génération ne retire pas le même visuel du décor

- **Type** : Bug · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow 2026-12-09 (GB-139)

## Constat

GB-139 exclut l'image du héros du décor à la génération et au changement de thème (`ThemeSlotSource.taken`), mais `PUT /slots/hero` après la génération ne recalcule pas les emplacements du thème : une voiture choisie ensuite comme héros peut rester posée comme décor (le script `smoke:composites` le fait volontairement).

## Piste de correction

Dans `ProjectStore.setSlot` pour le slot hero, repasser par `slotPicks` avec `taken` les emplacements marqués `from:'theme'` dont l'url égale celle du nouveau héros, sans toucher à ce que l'enfant a choisi.

## Résolution

Fait. `ProjectStore.setSlot` : après un `PUT /slots/hero` sur un jeu généré, `repickThemeSlotsTakenByHero` repasse par `slotPicks` les emplacements marqués `from: 'theme'` dont l'image est l'une de celles du nouveau héros, avec `taken` = images du héros + images des autres emplacements (une image ne sert qu'un emplacement). Un emplacement choisi par l'enfant n'est jamais touché ; sans autre image convenable, l'emplacement est retiré (le jeu dessine sa forme). Deux tests dans `themes.test.ts` (décor re-tiré, choix de l'enfant conservé).
