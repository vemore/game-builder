# GB-142 — Test de fumée : « held keys move the hero inside the iframe » instable

- **Type** : Dette · **Priorité** : Basse · **Statut** : prêt
- **Origine** : intégration de GB-100, 2026-12-09

## Constat

`npm run smoke` a échoué une fois sur `held keys move the hero inside the iframe (0 -> 2)` (le héros a bougé de 2 px seulement), puis est passé sans changement au second essai, avec la même bibliothèque. Seuil ou temporisation trop justes, sans lien avec GB-100.

## Piste de correction

Maintenir les touches plus longtemps ou attendre le déplacement par sondage (avec délai maximal) au lieu d'une durée fixe ; relancer la boucle plusieurs fois pour confirmer la stabilité.
