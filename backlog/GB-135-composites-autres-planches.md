# GB-135 — Étendre les éléments composés aux autres planches

- **Type** : Contenu · **Priorité** : Basse · **Statut** : fait
- **Origine** : relecture de GB-100, 2026-12-09

## Constat

Pico-8 City, RPG Urban, Tiny Town, Tiny Farm, Tiny Battle, Monochrome Pirates, 1-Bit Pack, Pixel Platformer et extensions, Pico-8 Platformer, Scribble Dungeons : seule Roguelike Modern City est passée par l'agent d'assemblage (GB-100).

## Piste de correction

Ajouter une entrée `SHEETS` par planche, lancer `compose-packs --dry-run --review`, puis faire passer les packs un à un (voir le recensement dans `packages/shared/src/pack-roles.ts`).

## Réalisation

Fait pour l'essentiel (2026-12-09) :

- Une entrée `SHEETS` par planche (tilemaps `tilemap_packed.png` des packs Kenney, sans marge, `composeOnly: true`) : Pico-8 City, RPG Urban, Tiny Town, Tiny Farm, Tiny Battle, Monochrome Pirates, Pixel Platformer et ses 3 extensions, Pico-8 Platformer, Scribble Dungeons ; le 1-Bit Pack avait déjà la sienne. `--dry-run --review` sur les 14 planches (grilles et candidats relus).
- Vrai passage du modèle sur 13 packs (12 appels, environ 0,76 USD au total, quota à 11 % sur 5 h). Relus et validés : **Pico-8 City** (16 éléments : voitures et bus de profil, vues de dessus, arbres), **RPG Urban** (22 : lampadaires, panneaux, arbres et bosquets, taxi et voitures de face et de dos ; l'agent avait appelé `top` les vues de dos d'une tuile de large : corrigées à la main en `back`, décor seulement ; les voitures vues de face ne sont pas héros non plus, un véhicule retourné en miroir pour tourner à gauche serait faux ; le prompt le dit), **Tiny Town** (7 : grands arbres, bosquets, clôtures), **Tiny Farm** (3 arbres). Ces quatre packs ont un fichier curé commité (`assets-tools/composites/`) et sont dans `COMPOSITE_SHEETS` ; les `extra` (personnages d'une case, deux abreuvoirs empilés pris pour un) n'ont pas été promus.
- Sans objet à garder, donc hors recensement : Tiny Battle (flèches, cadre), Monochrome Pirates (bannière, barque), 1-Bit Pack (une échelle), Pixel Platformer et extensions (échelle, panneaux, fleur, pelle, clôtures, bougies), Pico-8 Platformer ; Scribble Dungeons n'a aucun objet multi-tuiles (0 candidat). Leurs entrées `SHEETS` restent, on les ajoute à `COMPOSITE_SHEETS` pour refaire un passage.
- Vérifié : l'indexeur sur une copie de 5 packs (86 éléments assemblés, héros `kenney-pico-8-city/red-car-right`... en vue `topdown`, schémas valides) et `composite-curated-real.test.ts` (sha de la planche, grille, images visibles, groupes entiers du détecteur, héros orientables) avec la bibliothèque déployée.
- Reste (voir les tickets créés) : regarder en vrai Chrome des jeux des thèmes city / town / farm avec les nouveaux éléments (GB-115).
