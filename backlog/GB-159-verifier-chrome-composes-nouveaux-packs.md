# GB-159 — Regarder en vrai Chrome les jeux avec les nouveaux éléments composés (Pico-8 City, RPG Urban, Tiny Town, Tiny Farm)

- **Type** : Contenu · **Priorité** : Basse · **Statut** : prêt
- **Origine** : workflow 2026-12-09 (GB-135)

## Constat

Les captures `smoke:composites` (Playwright, WebGL logiciel) n'ont été regardées que pour Pico-8 City et Roguelike Modern City ; l'échelle des vues de face des taxis et voitures de RPG Urban (22 px) et le rendu des bosquets et clôtures de Tiny Town en décor n'ont pas été vérifiés dans le studio.

## Piste de correction

Ajouter ces packs à la sous-section GB-100 de GB-115 : créer un jeu vue de dessus avec les thèmes city / town / farm, vérifier l'échelle du décor et que les héros voiture de Pico-8 City tournent bien.
