# GB-038 — Packs dessinés à la main (scribble) sans héros, ennemi ni pièce dans les index

- **Type** : Contenu · **Priorité** : basse · **Statut** : prêt
- **Origine** : workflow GB-022 (2026-12-07)

## Constat

kenney-scribble-dungeons a 4 sprites de personnages, kenney-scribble-platformer-expansion et kenney-sketch-desert aucun. Classés en tileset, l'emplacement héros les refuse (kind tileset non accepté) et heroes.json n'a aucun héros dessiné à la main. Les jeux hand-drawn n'ont ni héros, ni ennemi, ni pièce thématiques ; l'enregistreur d'aperçus contourne en téléversant le personnage.

## Piste de correction

Indexer les dossiers Characters des packs scribble comme héros (règle de heroes.mjs) et donner aux sprites d'objets et d'ennemis scribble un kind ou des tags que reconnaît theme-slots.ts.

## Décisions (réponses de l'utilisateur, 2026-12-07)

- Pas de décision utilisateur nécessaire : piste de correction technique à appliquer (vérifiée par l'orchestrateur, 2026-12-07).
