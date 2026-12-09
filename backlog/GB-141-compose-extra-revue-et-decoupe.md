# GB-141 — Éléments composés : revue des `extra`, jardinières mal groupées, découpe du détecteur

- **Type** : Dette · **Priorité** : Basse · **Statut** : prêt
- **Origine** : intégration de GB-100, 2026-12-09

## Constat

Le détecteur de candidats fusionne parfois des objets voisins (jardinières et objets similaires). Les jardinières des lignes 4 à 9 de la planche Roguelike Modern City sont groupées à tort comme des « bancs ». Les éléments `extra` n'ont pas de parcours de revue (`--review` / `--promote`).

## Piste de correction

Ajouter le parcours de revue et de promotion des `extra`, corriger le groupement des jardinières dans la description curée, et améliorer l'heuristique de découpe du détecteur (séparer les objets adjacents).
