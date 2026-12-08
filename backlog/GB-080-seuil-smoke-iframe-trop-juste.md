# GB-080 — Test de fumée : seuil de déplacement dans l'iframe du studio trop juste

- **Type** : Dette de test · **Priorité** : Moyenne · **Statut** : prêt
- **Origine** : workflow 5 (2026-12-08)

## Constat

`npm run smoke` échoue souvent sur « held keys move the hero inside the iframe » : le héros avance de 136 à 175 px en 2,5 s alors que le seuil est de 150 px. Mesuré le 2026-12-08 avec les gabarits d'avant et d'après GB-059 : 4 échecs sur 5 avec les anciens, 5 sur 5 avec les nouveaux, mêmes distances. Le rendu logiciel est plus lent dans l'iframe (la page directe atteint 250 px et plus).

## Piste de correction

Dans `playFromStudio` de `tools/smoke/smoke.mjs`, attendre que le héros ait dépassé la distance (avec un délai maximal d'environ 10 s) au lieu de mesurer après une durée fixe.
