# GB-070 — Changer le thème après la génération ne met pas à jour couleurs ni slot de sol

- **Type** : Dette · **Priorité** : Basse · **Statut** : prêt
- **Origine** : workflow workflow 4 (2026-12-07)

## Constat

La palette du thème (skyColor, groundColor, grassColor) et le slot ground ne sont écrits qu'à generate(). Changer l'étape thème sur un jeu déjà généré laisse les anciennes couleurs et slots, comme pour les autres slots de thème.

## Piste de correction

Décider si un changement de thème après génération doit réappliquer palette et slots, ou si le thème est figé une fois le jeu créé.

## Décision (utilisateur, 2026-12-08)

Réappliquer le thème : couleurs, sol, ennemis et objets suivent le nouveau thème, sauf les valeurs et emplacements que l'enfant a modifiés lui-même.
