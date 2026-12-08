# GB-106 — Vue du dessus : relire les sols choisis par `pickGroundSlot` pour chaque thème

- **Type** : Dette · **Priorité** : Basse · **Statut** : prêt
- **Origine** : workflow 2026-12-08

## Constat

`kenney-tiny-farm` n'a que des tuiles à fond intégré (cultures, terre) ; le sol était une rangée de carottes, contourné par `groundTiles: []`. D'autres packs numérotés peuvent avoir le même défaut.

## Piste de correction

Relire visuellement le sol retenu pour chaque thème en vue du dessus et corriger au besoin (voir aussi le sol jaune du thème Espace).
