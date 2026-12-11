# GB-159 — Regarder en vrai Chrome les jeux avec les nouveaux éléments composés (Pico-8 City, RPG Urban, Tiny Town, Tiny Farm)

- **Type** : Contenu · **Priorité** : Basse · **Statut** : prêt
- **Origine** : workflow 2026-12-09 (GB-135)

## Constat

Les captures `smoke:composites` (Playwright, WebGL logiciel) n'ont été regardées que pour Pico-8 City et Roguelike Modern City ; l'échelle des vues de face des taxis et voitures de RPG Urban (22 px) et le rendu des bosquets et clôtures de Tiny Town en décor n'ont pas été vérifiés dans le studio.

## Piste de correction

Ajouter ces packs à la sous-section GB-100 de GB-115 : créer un jeu vue de dessus avec les thèmes city / town / farm, vérifier l'échelle du décor et que les héros voiture de Pico-8 City tournent bien.

## Passe Chrome (2026-12-11)

- [x] Vu en Chrome (2026-12-11) : vue du dessus Tiny Town (thème town) : les maisons composées sont nettement plus grandes que le héros et les arbres, lisibles ; Grande ville pixel art (RPG Urban) : façades rouges lisibles à l'échelle du jeu ; Ferme : arbres, buissons, mare à bonne échelle ; Désert : cactus, palmiers, mare corrects. Deux maisons se chevauchent encore (déjà GB-172).
- Non vérifié : héros voiture de Pico-8 City qui tournent, échelle des voitures RPG Urban (22 px), clôtures de Tiny Town (non visibles sur la carte générée), blocage du héros par les maisons (la touche maintenue n'est pas possible depuis l'outil Chrome, `GB_TEST_HOOK` coupé sur l'instance déployée). Le ticket reste « prêt ».
