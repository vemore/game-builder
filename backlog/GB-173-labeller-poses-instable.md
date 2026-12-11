# GB-173 — Labeller de poses instable sur old-hero, girl-adventurer et cat-idle

- **Type** : Dette · **Priorité** : Basse · **Statut** : prêt
- **Origine** : workflow du 2026-12-11 (constat hors sujet)

## Constat

sheets:check mesure maintenant l'instabilité : cat-idle reçoit un faux saut sur la ligne 3 une passe sur deux, old-hero et girl-adventurer permutent saut et blessure entre les lignes 2 et 3. Le prompt n'a pas été changé.

## Piste de correction

Revoir le prompt sheet-poses (confiance ou justification par ligne, vote sur plusieurs appels en production), puis relancer sheets:check --passes 5 contre expectations.json.
