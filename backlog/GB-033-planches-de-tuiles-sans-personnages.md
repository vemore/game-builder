# GB-033 — Scènes et emplacements de thème vides pour les packs en simples planches de tuiles

- **Type** : Amélioration · **Priorité** : basse · **Statut** : prêt
- **Origine** : workflow GB-022 (2026-12-07)

## Constat

Beaucoup de packs pixel-art (kenney-tiny-town, tiny-farm, pixel-shmup, platformer-art-pixel-redux...) sont de simples planches de tuiles sans personnages, ennemis ni pièces étiquetés dans le manifest. Leurs cartes de thème n'affichent que le sol (plus un héros emprunté à un pack compatible) et `pickThemeSlots` laisse enemy, coin et gem vides : ces jeux retombent sur le dessin du gabarit.

## Piste de correction

Classer les tuiles individuelles (personnage, ennemi, objet) par vision ou par plages de tuiles connues, ou étendre l'index des héros à plus de packs de tuiles ; s'en servir pour l'acteur de scène, les extras et les emplacements de thème.

## Décisions (réponses de l'utilisateur, 2026-12-07)

- Pas de décision utilisateur nécessaire : piste de correction technique à appliquer (vérifiée par l'orchestrateur, 2026-12-07).
