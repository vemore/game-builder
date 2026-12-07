# GB-018 — Mots du glossaire inaccessibles au clavier dans les cartes de choix

- **Type** : Accessibilité · **Priorité** : basse · **Statut** : prêt
- **Origine** : constat remonté par un agent pendant le traitement de GB-001 à GB-007 (2026-12-06)

## Constat

Dans les cartes de choix de l'assistant, un mot du glossaire fonctionne à la souris ou au toucher, mais pas au clavier : un bouton ne peut pas contenir un autre bouton.

## Piste de correction

Revoir la structure des cartes (carte non-bouton avec un bouton de sélection distinct), ou proposer l'info-bulle par un raccourci clavier quand la carte a le focus.

## Décisions (réponses de l'utilisateur, 2026-12-07)

- La carte de choix n'est plus un bouton : la carte entière reste cliquable, et un vrai bouton « Choisir » prend le focus clavier. Les mots du glossaire deviennent atteignables au clavier.
