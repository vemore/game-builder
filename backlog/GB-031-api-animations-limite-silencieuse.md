# GB-031 — /api/animations tronque silencieusement à 50 résultats

- **Type** : Amélioration · **Priorité** : basse · **Statut** : prêt
- **Origine** : workflow GB-022 (2026-12-07)

## Constat

Sans paramètre `limit`, /api/animations renvoie au plus 50 entrées alors que `total` annonce 63 (new-platformer-pack). Un consommateur qui ignore `total` rate des animations (slime-normal-walk, torch-on-move).

## Piste de correction

Documenter la limite par défaut dans CONTRACTS I.5, ou la relever, ou ajouter la pagination (offset), avant que GB-013 ou les outils de l'IA consomment l'endpoint.
