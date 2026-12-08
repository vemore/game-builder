# GB-088 — Le compagnon ne trouve pas les héros animés de la bibliothèque

- **Type** : Fonctionnel · **Priorité** : Moyenne · **Statut** : fait
- **Origine** : session du 2026-12-08, projet de test « Test » (3 tours de suite annulés)

## Constat

À la demande « prends un personnage animé », `search_assets` (`hero walk`, animations, `scope: all`) ne renvoie rien et le compagnon affirme qu'il n'y en a pas. Or `/api/heroes` liste 60 héros, dont 37 avec une animation de marche : les outils de l'IA ne consultent pas `heroes.json`.

## Piste de correction

Donner au compagnon un outil de recherche de héros (images de marche, emplacement `hero`). À décider : que proposer quand aucun héros animé n'existe dans le style du jeu (cas de « dessin à la main »), et si le compagnon peut changer l'emplacement `hero` lui-même.

## Décision (utilisateur, 2026-12-08)

Donner au compagnon un outil de recherche de héros. Il remplace lui-même l'emplacement `hero` et l'explique (l'enfant peut annuler). Si aucun héros animé n'existe dans le style du jeu, garder un héros du bon style, animer la marche par code et le dire à l'enfant.

## Réalisé (2026-12-08)

Outils `search_heroes` et `set_hero` pour le compagnon (filtre de style, héros animé, planches, vaisseaux), notes quand aucun héros animé ne convient. Vérifié par tests unitaires et par 3 échanges réels avec le compagnon sur l'instance déployée (héros pris, annulation correcte).
