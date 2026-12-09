# GB-141 — Éléments composés : revue des `extra`, jardinières mal groupées, découpe du détecteur

- **Type** : Dette · **Priorité** : Basse · **Statut** : fait
- **Origine** : intégration de GB-100, 2026-12-09

## Constat

Le détecteur de candidats fusionne parfois des objets voisins (jardinières et objets similaires). Les jardinières des lignes 4 à 9 de la planche Roguelike Modern City sont groupées à tort comme des « bancs ». Les éléments `extra` n'ont pas de parcours de revue (`--review` / `--promote`).

## Piste de correction

Ajouter le parcours de revue et de promotion des `extra`, corriger le groupement des jardinières dans la description curée, et améliorer l'heuristique de découpe du détecteur (séparer les objets adjacents).

## Réalisation

Fait (2026-12-09) :

- Revue et promotion des `extra` : `compose-packs --review <dossier>` écrit `<pack>-extra.png` et liste les éléments à relire (blocs tracés par le modèle, candidats sous 0,7) avec leurs tuiles ; `--promote --accept id,id|all` promeut les candidats sûrs plus les éléments nommés (ils deviennent `curated`), en complétant un fichier curé existant de la même planche (jamais de remplacement, pas de doublon d'id ni de tuiles) ; `--no-model` relit et promeut sans appel. Code : `apps/server/src/assets/compose-promote.ts`, tests `compose-promote.test.ts` (6).
- Détecteur : une composante est coupée le long d'une ligne de tuiles où le contact est mince (pixels alignés sous la moitié de ce que portent les bords : deux étals côte à côte, comme les étals de Roguelike Modern City, colonne 34-36 lignes 14-15, devenus deux candidats) ; deux objets collés sur presque tout leur bord (les deux statues) ne se séparent pas ainsi, le modèle les décrit par `extra`. Tests : `composite-candidates.test.ts` (2 nouveaux), `composite-real-sheet.test.ts` (tous les éléments curés restent des groupes entiers du détecteur).
- Jardinières : à l'inspection de la planche, le détecteur les sépare déjà (un candidat par jardinière, 3 x 1 tuiles) et le fichier curé n'en décrivait aucune. Ajout des 9 jardinières (verte, orange, turquoise, trois variantes chacune, lignes 4 à 9), chacune son propre élément, hors du groupe des bancs ; ajout aussi des lampadaires, du stand de marché et des panneaux issus du passage réel (GB-140). Le curé passe de 21 à 38 éléments.
