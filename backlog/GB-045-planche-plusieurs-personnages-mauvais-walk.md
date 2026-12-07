# GB-045 — Planche à plusieurs personnages : un ennemi peut être pris pour le walk du héros

- **Type** : Bug · **Priorité** : basse · **Statut** : prêt
- **Origine** : workflow GB-022 (2026-12-07)

## Constat

Pour classic-hero-and-baddies-pack (« Standard sprites upd.png »), la plus longue suite de poses similaires est un ennemi (6 poses rouges) : le héros téléchargé est l'ennemi. La règle de la plus longue suite ne sait pas quel personnage est le héros.

## Piste de correction

Noter les suites d'une planche (préférer celle qui a aussi des lignes idle/jump proches) ou demander au modèle (déjà appelé au téléchargement pour les planches à plusieurs lignes) quelle ligne est le walk du héros, pas seulement jump et hurt.

## Décisions (réponses de l'utilisateur, 2026-12-07)

- Pas de décision utilisateur nécessaire : piste de correction technique à appliquer (vérifiée par l'orchestrateur, 2026-12-07).
