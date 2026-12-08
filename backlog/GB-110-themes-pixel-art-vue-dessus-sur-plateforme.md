# GB-110 — Thèmes pixel art à vue du dessus seule (Désert, Ville, Château, Donjon, Pirates) acceptés sur un plateforme

- **Type** : Incohérence · **Priorité** : Basse · **Statut** : à affiner
- **Origine** : workflow 2026-12-08

## Constat

`/api/themes?style=pixel-art` donne ces thèmes avec `views: ['topdown']` seulement, mais l'API les accepte sur un jeu de plateforme, généré avec des tuiles de vue du dessus (décor sans tuiles de sol de côté).

## Piste de correction

Question : refuser ces thèmes pour un genre de côté (erreur ou masquage dans l'assistant), ou documenter le comportement ?
