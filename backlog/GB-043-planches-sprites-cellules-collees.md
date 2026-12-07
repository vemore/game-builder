# GB-043 — Planches dont les sprites remplissent leur cellule bord à bord : une seule image

- **Type** : Bug · **Priorité** : basse · **Statut** : prêt
- **Origine** : workflow GB-022 (2026-12-07)

## Constat

Une planche réelle comme piggy_look_anim-sheet.png (OpenGameArt « piglook-sprite-sheet-32x32 », 96x96, poses 3x3 sans marge) donne une seule image car les poses se touchent et `detectGrid` ne trouve aucun vide. Limite connue, documentée en section G de CONTRACTS.

## Piste de correction

Quand l'image est un seul gros bloc dont la largeur et la hauteur sont des multiples exacts d'une taille de cellule plausible (indice de nom `32x32` ou cellules carrées égales), la découper en grille régulière et garder les lignes de poses similaires. Ajouter la planche à apps/server/test/fixtures/sheets/ avec son walk attendu.

## Décisions (réponses de l'utilisateur, 2026-12-07)

- Pas de décision utilisateur nécessaire : piste de correction technique à appliquer (vérifiée par l'orchestrateur, 2026-12-07).
