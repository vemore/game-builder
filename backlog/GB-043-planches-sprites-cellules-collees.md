# GB-043 — Planches dont les sprites remplissent leur cellule bord à bord : une seule image

- **Type** : Bug · **Priorité** : basse · **Statut** : fait
- **Origine** : workflow GB-022 (2026-12-07)

## Constat

Une planche réelle comme piggy_look_anim-sheet.png (OpenGameArt « piglook-sprite-sheet-32x32 », 96x96, poses 3x3 sans marge) donne une seule image car les poses se touchent et `detectGrid` ne trouve aucun vide. Limite connue, documentée en section G de CONTRACTS.

## Piste de correction

Quand l'image est un seul gros bloc dont la largeur et la hauteur sont des multiples exacts d'une taille de cellule plausible (indice de nom `32x32` ou cellules carrées égales), la découper en grille régulière et garder les lignes de poses similaires. Ajouter la planche à apps/server/test/fixtures/sheets/ avec son walk attendu.

## Décisions (réponses de l'utilisateur, 2026-12-07)

- Pas de décision utilisateur nécessaire : piste de correction technique à appliquer (vérifiée par l'orchestrateur, 2026-12-07).

## Avancement (2026-12-07)

- Le constat tenait : la planche réelle (piglook-sprite-sheet-32x32, 96x96) donnait une seule image de 16x22, car `detectGrid` choisissait la grille la plus fine acceptable (16x32, qui coupe les corps en deux, 3 % de pixels croisés) au lieu de la vraie grille 32x32 (0,1 %).
- Correctif dans `detectGrid` (`apps/server/src/assets/sprite-sheet.ts`) : seules les grilles qui croisent au plus 3 fois le minimum de pixels (ou 1 % de la masse) concourent, la plus fine d'entre elles gagne. Pas besoin d'indice de nom : la géométrie suffit. Une grille plus fine que la vraie coupe des corps et croise bien plus de pixels.
- Fixtures : `piglook-32x32.png` (walk de 3, 32x22), vérifiée sur la vraie page OpenGameArt ; test synthétique « fill their cell from edge to edge ». Effet de bord : `egyptian-catalogue.png` (renommée `egyptian-rpg.png`) n'était un « catalogue » que par accident de grille ; c'est un personnage vu des quatre côtés, désormais accepté (walk de 4).
