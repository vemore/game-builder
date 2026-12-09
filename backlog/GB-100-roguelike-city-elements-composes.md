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

## Réalisation

Fait (2026-12-09) :

- Types partagés (`packages/shared/src/composites.ts`), `PackRoleItem.composite` et `HeroEntry.composite`, `COMPOSITE_SHEETS` (planche `city` de Roguelike Modern City).
- Assemblage et détection des candidats (`compose-image.ts`, `compose-render.ts`) : parties à 16 px, rognage, clé magenta rendue transparente.
- Job de vision `PackComposeJob` et CLI `compose-packs` (`ModelCallGate` extrait, partagé avec `PackVisionJob`), champ `compose` de `GET /api/packs`.
- Description curée `assets-tools/composites/kenney-roguelike-modern-city-pack.json` (21 éléments), prioritaire sur les fichiers du job tant que le sha256 de la planche correspond.
- Indexeur : images assemblées dans `<pack>/_composed/`, entrées `composed` du manifeste, héros composés, `composites.json` ; exposition aux emplacements de thème, aux aperçus, à `ProjectStore` et à `ThemeCatalog`.
- Documentation (CONTRACTS §0, §I.3, §G, §I.7, §I.8, SPEC §2 et §5, `CLAUDE.md`, README d'assets-tools) et script `smoke:composites`.

Écarts :

- Aucun vrai passage de l'agent de vision : la description a été écrite à la main à partir de la sortie du détecteur. Le job n'est testé qu'avec un faux exécuteur (GB-140).
- Une seule planche par pack en v1 (GB-135).
- Paire `véhicule` / `vehicle` ajoutée à `asset-labels.ts` pour la recherche.
- `blocked` et vision-first implémentés dans `ModelCallGate`.
- Le serveur lance l'indexeur après un job et l'évite pendant un téléchargement ou une indexation (GB-138 pour l'annulation).

À voir dans le vrai Chrome : voir GB-115, sous-section GB-100.

Tickets issus du chantier : GB-135 à GB-141.
