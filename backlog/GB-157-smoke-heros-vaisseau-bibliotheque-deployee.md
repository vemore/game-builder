# GB-157 — Le test de fumée échoue sur le héros de vaisseau arcade avec la bibliothèque déployée

- **Type** : Dette · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow 2026-12-09 (GB-140)

## Constat

`npm run smoke -- --assets ~/docker/game-builder/data/assets` échoue sur `PUT slots/hero` « kenney-pixel-shmup/0004 does not fit the game view » (`errors:hero_wrong_view`), y compris sur le commit 924f5c0 : le `heroes.json` déployé semble antérieur au classement des vues des vaisseaux (GB-065 / GB-145). Les contrôles de touches maintenues de race-3d et de `smoke:composites` sont aussi instables sous WebGL logiciel.

## Piste de correction

Réindexer la bibliothèque déployée (`heroes.json`) puis relancer le test de fumée ; rendre les seuils de déplacement du héros de race-3d et de composite-shots tolérants à la charge (attendre une position plutôt qu'une durée fixe). Voir aussi GB-150 et GB-153.

## Résolution

(1) Le héros de vaisseau : voir GB-150, le `heroes.json` déployé est à jour et le scénario passe ; aucune réindexation. (2) Les contrôles de touches maintenues : race-3d, voir GB-148 / GB-153 ; `smoke:composites` n'attend plus une durée fixe (1 s puis 1,6 s) mais maintient la touche jusqu'à ce que le héros ait parcouru 40 px (15 s au plus). Vérifié : `smoke:composites` complet sur la bibliothèque déployée, tout est vert.
