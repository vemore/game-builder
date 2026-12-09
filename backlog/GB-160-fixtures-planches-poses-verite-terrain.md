# GB-160 — Fixtures de planches : le labeller de poses donne des réponses instables

- **Type** : Amélioration · **Priorité** : Basse · **Statut** : prêt
- **Origine** : workflow 2026-12-09 (GB-120)

## Constat

Après l'assouplissement du prompt sheet-poses (GB-120), `sheets:check` donne des réponses différentes d'un passage à l'autre (knight-guy, classic-hero) et un saut probablement faux sur cat-idle et player-sprite. Aucune vérité terrain n'est enregistrée pour les fixtures.

## Piste de correction

Ajouter un fichier d'attentes par planche (lignes jump/hurt vraies ou null) et faire comparer `sheets:check` à ces attentes, avec plusieurs passages par planche.
