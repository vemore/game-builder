# GB-072 — Assistant : Hand-drawn + Prairie / Espace refusé en 400, seul Désert existe en dessiné à la main

- **Type** : Bug · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow workflow 4 (2026-12-07)

## Constat

POST /wizard avec style=hand-drawn et theme=grassland ou space renvoie 400 (theme_unavailable) car seul Désert existe dans ce style. Cela correspond au catalogue, probablement voulu. Le contrôle « répéter en Hand-drawn » n'a donc pu se faire que pour Désert.

## Piste de correction

Aucun correctif a priori ; confirmer que l'interface de l'assistant n'affiche que les thèmes existant pour le style.

## Décision (vérifié dans le code et sur l'instance déployée, 2026-12-08)

Clos sans changement : l'étape Thème n'affiche que les cartes de `GET /api/themes`, filtrées par style et par genre. Le 400 ne concerne que les appels directs à l'API.
