# GB-027 — Pack incertain kenney-desert-shooter-pack à revoir à l'œil

- **Type** : Donnée · **Priorité** : basse · **Statut** : fait
- **Origine** : workflow GB-022 (2026-12-07)

## Constat

Après la passe de vision, kenney-desert-shooter-pack (noms : pixel-art, desert, topdown) reste incertain (confiance 0,55, raison `style-from-size` : le style ne vient que de la taille des sprites). Personne n'a regardé la planche pour décider si c'est du pixel art.

## Piste de correction

Regarder la planche (`npm run classify-packs -w @game-builder/server -- --only kenney-desert-shooter-pack --force` ou les Previews du pack), puis ajouter une correction `classify` dans sources.json (style pixel-art ou cartoon, thème desert, vue topdown) ou marquer le pack inutilisable pour les thèmes.

## Avancement

Fait (2026-12-07) : Planche (Preview, Sample A) regardée : pixel art 16 px, vue de dessus, décor désertique (sable, cactus, tuiles violettes/turquoise), héros, armes, viseurs, police et UI. Correction `classify` ajoutée dans sources.json : styles pixel-art, themes desert, views topdown (confiance 1, plus incertain). Ré-indexé sur l'instance déployée.

Suivi (2026-12-07, retours du test navigateur) : reclasser le pack en faisait le pack principal du thème Désert pixel-art, ce qui a révélé deux manques. (1) La carte du thème dessinait des sprites de personnages et d'interface comme sol : les tuiles numérotées des dossiers Enemies/Players/Interface portent le tag `tiles`. Le sol exclut maintenant les images taguées personnage / ennemi / objet / arme / interface, et `classify.groundTiles` (sources.json, chemins relatifs au pack, repris dans `PackEntry.groundTiles`) permet de fixer à l'œil les tuiles de sol d'un pack aux fichiers numérotés ; pour ce pack : `tile_0065` et `tile_0064` de PNG/Tiles/Tiles (sable clair). (2) Le pack n'avait aucun héros indexé : ajout d'une source dans `assets-tools/src/lib/heroes.mjs` (Players/Tiles : renarde, ourson, souris, lapin ; 4 poses chacun, marche de 2 images, idle partagé), donc l'étape héros affiche ces 4 héros en premier pour le thème Désert pixel-art (groupe du thème) et la carte du thème fait marcher la renarde. Tests ajoutés (heroes, sources, aperçu de thème).
