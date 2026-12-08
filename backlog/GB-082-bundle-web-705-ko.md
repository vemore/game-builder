# GB-082 — Bundle web de 705 Ko en un seul morceau

- **Type** : Performance · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow 5 (2026-12-08)

## Constat

`npm run build` avertit que le bundle de `apps/web` dépasse 500 Ko (705 Ko après minification).

## Piste de correction

Charger à la demande (`import()`) les écrans lourds, par exemple la vue du code. À décider : le gain vaut-il l'effort sur un réseau local ?

## Décision (utilisateur, 2026-12-08)

Clos sans suite : gain à peine perceptible sur le réseau local.
