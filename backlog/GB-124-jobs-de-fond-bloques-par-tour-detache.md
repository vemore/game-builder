# GB-124 — Jobs de fond bloqués par un tour détaché sans client

- **Type** : Dette · **Priorité** : Basse · **Statut** : prêt
- **Origine** : workflow 2026-12-09 (GB-116)

## Constat

x

## Piste de correction

`hasAnyTurn()` reste vrai tant qu'un tour détaché existe (notamment en file d'attente quota sans personne), donc le classement des packs par vision et les poses de sheets attendent.
