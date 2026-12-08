# GB-091 — « Réessayer » absent après un message envoyé pendant qu'un plan attend

- **Type** : UX · **Priorité** : Basse · **Statut** : prêt
- **Origine** : workflow 6 (2026-12-08)

## Constat

La conversation ne dit pas si un message répond à un plan. Par prudence, le chat ne propose pas « Réessayer » quand la réponse précédente du compagnon porte un plan, même pour un message ordinaire.

## Piste de correction

Enregistrer l'action (plan, suite, construction) sur le message de l'enfant et s'en servir au lieu de comparer les textes.
