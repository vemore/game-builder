# GB-052 — Thèmes Bonbons, Cuisine, Usine : aucun ennemi dans les packs du thème

- **Type** : Fonctionnel · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow tickets prêts (2026-12-07)

## Constat

Les extensions kenney-pixel-platformer-(farm|food|industrial)-expansion ne contiennent que des tuiles, objets et plantes (aucun ennemi), et leurs packs compatibles non plus : l'ennemi des jeux Bonbons, Cuisine et Usine reste le dessin du gabarit. kenney-pico-8-platformer a des tuiles à fond opaque, inutilisables comme sprites.

## Piste de correction

Ajouter le pack de base kenney-pixel-platformer (ennemis, héros) à sources.json (profil full), ou accepter un ennemi emprunté à un pack pixel art de même taille (tiny-dungeon) en dernier recours. Gérer le fond opaque de pico-8 (clé de couleur).

## Questions ouvertes

- Quelle option : ajouter le pack de base ou emprunter un ennemi ?

## Avancement

- 2026-12-07, **fait** (revérifié : les trois extensions n'ont toujours aucun ennemi ; l'option « pack de base » est retenue, l'emprunt à tiny-dungeon reste le dernier recours que fait déjà l'étage « packs compatibles » de `pickThemeSlots`).
  - `kenney-pixel-platformer` (OpenGameArt `pixel-platformer-0`, CC0 vérifié par le script, profil `full`, hash dans `checksums.lock.json`) ajouté à `sources.json`. La planche `Tiles/Characters` (24 px) donne 6 ennemis (robots à foreuse, grands et petits robots, chauves-souris, blocs fâchés, boule à piques) ; `pack-roles.ts` en fait des animations de 2 images. Le pack est compatible avec les extensions Cuisine / Ferme / Usine (même style, même vue, même résolution) : leurs jeux reçoivent ces ennemis animés au lieu du dessin du gabarit (vérifié avec `pickThemeSlots` sur l'index réel : Cuisine et Usine, `enemy` et `enemy2` = animations du pack de base).
  - Héros (`heroes.mjs`) : cinq petits astronautes (vert, bleu, rose, jaune, beige), marche de 2 images, proposés en premier pour les thèmes qui listent le pack. Le pack devient le pack principal du thème pixel art Prairie ; il y fournit aussi pièces, diamant / clé et décor (pin, cactus, champignon, pousses, panneaux).
  - Bonbons : il n'existe pas de thème pixel art Bonbons (seulement Cuisine, `food`) ; le thème Bonbons des autres styles n'est pas concerné.
  - Non fait : la clé de couleur de pico-8 (tuiles à fond opaque), toujours inutilisée comme sprites ; non nécessaire maintenant que les ennemis viennent du pack de base.
  - Tests : `sources.test.mjs`, `heroes.test.mjs`, `theme-data.test.ts`.
