# GB-156 — Le changement de héros après génération ne retire pas le même visuel du décor

- **Type** : Bug · **Priorité** : Basse · **Statut** : prêt
- **Origine** : workflow 2026-12-09 (GB-139)

## Constat

GB-139 exclut l'image du héros du décor à la génération et au changement de thème (`ThemeSlotSource.taken`), mais `PUT /slots/hero` après la génération ne recalcule pas les emplacements du thème : une voiture choisie ensuite comme héros peut rester posée comme décor (le script `smoke:composites` le fait volontairement).

## Piste de correction

Dans `ProjectStore.setSlot` pour le slot hero, repasser par `slotPicks` avec `taken` les emplacements marqués `from:'theme'` dont l'url égale celle du nouveau héros, sans toucher à ce que l'enfant a choisi.
