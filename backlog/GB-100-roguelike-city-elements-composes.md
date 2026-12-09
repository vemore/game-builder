# GB-100 — Packs à éléments composés (voitures, personnages en morceaux) : chantier d'assemblage par un agent spécialisé

- **Type** : Contenu · **Priorité** : Moyenne · **Statut** : fait
- **Origine** : workflow 2026-12-08

## Constat

La planche a des tuiles de 16 px séparées d'1 px et ses voitures s'étalent sur 2 à 4 cases ; un seul rectangle les couperait. Le pack n'a aucun personnage : seul du décor d'une case est proposé.

## Piste de correction

Décision du 2026-12-09 : ne pas traiter le seul pack Roguelike Modern City, mais mettre en place un chantier général pour les packs dont les éléments sont faits de plusieurs morceaux à assembler (voitures sur plusieurs cases, personnages en parties séparées, bâtiments en tuiles).

1. Recenser les packs concernés de `sources.json` (planches à tuiles séparées, parties de personnages, kits modulaires).
2. Un agent ou une skill spécialisé, lancé hors ligne comme le classement des packs par vision, qui regarde la planche, repère les éléments composés et écrit leur description (liste de rectangles et positions relatives, nom lisible FR/EN, rôle) dans un fichier d'index du pack.
3. Ajouter les éléments composés à `HeroEntry` et `PackRoleItem`, puis leur rendu dans les gabarits (image assemblée au moment de l'indexation de préférence, pour que les jeux n'aient qu'une image à charger).
4. Commencer par Roguelike Modern City (voitures), vérifier en jeu, puis étendre aux autres packs.
