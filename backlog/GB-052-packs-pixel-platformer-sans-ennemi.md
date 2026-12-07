# GB-052 — Thèmes Bonbons, Cuisine, Usine : aucun ennemi dans les packs du thème

- **Type** : Fonctionnel · **Priorité** : Basse · **Statut** : prêt
- **Origine** : workflow tickets prêts (2026-12-07)

## Constat

Les extensions kenney-pixel-platformer-(farm|food|industrial)-expansion ne contiennent que des tuiles, objets et plantes (aucun ennemi), et leurs packs compatibles non plus : l'ennemi des jeux Bonbons, Cuisine et Usine reste le dessin du gabarit. kenney-pico-8-platformer a des tuiles à fond opaque, inutilisables comme sprites.

## Piste de correction

Ajouter le pack de base kenney-pixel-platformer (ennemis, héros) à sources.json (profil full), ou accepter un ennemi emprunté à un pack pixel art de même taille (tiny-dungeon) en dernier recours. Gérer le fond opaque de pico-8 (clé de couleur).

## Questions ouvertes

- Quelle option : ajouter le pack de base ou emprunter un ennemi ?
