# GB-110 — Thèmes pixel art à vue du dessus seule (Désert, Ville, Château, Donjon, Pirates) acceptés sur un plateforme

- **Type** : Incohérence · **Priorité** : Basse · **Statut** : prêt
- **Origine** : workflow 2026-12-08

## Constat

`/api/themes?style=pixel-art` donne ces thèmes avec `views: ['topdown']` seulement, mais l'API les accepte sur un jeu de plateforme, généré avec des tuiles de vue du dessus (décor sans tuiles de sol de côté).

## Piste de correction

Décision du 2026-12-09 : aller plus loin que le filtrage. Le premier choix de l'assistant propose **« 2D de côté »**, **« 2D vue du dessus »** et **« 3D »** au lieu de 2D / 3D.

- La vue choisie filtre ensuite les genres (plateforme et course de côté d'un côté ; aventure, labyrinthe et tir en vue du dessus de l'autre), les styles, les thèmes (`views` de `/api/themes`) et les héros.
- L'API refuse (400) un thème dont `views` ne contient pas la vue du genre.
- Mettre à jour SPEC.md, CONTRACTS.md, les aperçus et les clés i18n. Le champ `dimension` des projets existants reste valide (la vue se déduit du genre).
