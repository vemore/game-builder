# GB-072 — Assistant : Hand-drawn + Prairie / Espace refusé en 400, seul Désert existe en dessiné à la main

- **Type** : Bug · **Priorité** : Basse · **Statut** : à affiner
- **Origine** : workflow workflow 4 (2026-12-07)

## Constat

POST /wizard avec style=hand-drawn et theme=grassland ou space renvoie 400 (theme_unavailable) car seul Désert existe dans ce style. Cela correspond au catalogue, probablement voulu. Le contrôle « répéter en Hand-drawn » n'a donc pu se faire que pour Désert.

## Piste de correction

Aucun correctif a priori ; confirmer que l'interface de l'assistant n'affiche que les thèmes existant pour le style.

## Questions ouvertes

- L'interface masque-t-elle bien les thèmes indisponibles ?
