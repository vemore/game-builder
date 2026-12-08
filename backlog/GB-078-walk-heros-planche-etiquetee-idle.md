# GB-078 — Marche du héros d'une planche étiquetée : la ligne idle peut l'emporter sur la vraie marche

- **Type** : Amélioration · **Priorité** : Basse · **Statut** : prêt
- **Origine** : workflow workflow 4 (2026-12-07)

## Constat

Sur les planches à sections étiquetées (classic-hero-and-baddies-pack : IDLE, MOVEMENT, JUMP...), la règle géométrique choisit la plus longue suite de poses semblables du héros (la ligne idle de 4 poses, face et profil) et non la ligne MOVEMENT de 3 poses. Seul l'appel optionnel au modèle au téléchargement (champ « walk » de GB-045) peut corriger, et seulement s'il est disponible (quota, aucun tour d'enfant en cours).

## Piste de correction

Lire les titres de section d'une planche (petit OCR des titres en police pixel 5x7, ou demander au modèle avec la planche d'origine au téléchargement même sans autres suites) ou préférer les suites où les jambes alternent. Ajouter la vraie ligne de marche comme seconde attente de la fixture.

## Décision (utilisateur, 2026-12-08)

À faire avec le modèle : au téléchargement, lui montrer la planche d'origine même sans autres suites. Pas d'OCR ; la règle géométrique reste le repli. Ajouter la vraie marche à la fixture.
