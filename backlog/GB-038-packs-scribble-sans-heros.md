# GB-038 — Packs dessinés à la main (scribble) sans héros, ennemi ni pièce dans les index

- **Type** : Contenu · **Priorité** : basse · **Statut** : fait
- **Origine** : workflow GB-022 (2026-12-07)

## Constat

kenney-scribble-dungeons a 4 sprites de personnages, kenney-scribble-platformer-expansion et kenney-sketch-desert aucun. Classés en tileset, l'emplacement héros les refuse (kind tileset non accepté) et heroes.json n'a aucun héros dessiné à la main. Les jeux hand-drawn n'ont ni héros, ni ennemi, ni pièce thématiques ; l'enregistreur d'aperçus contourne en téléversant le personnage.

## Piste de correction

Indexer les dossiers Characters des packs scribble comme héros (règle de heroes.mjs) et donner aux sprites d'objets et d'ennemis scribble un kind ou des tags que reconnaît theme-slots.ts.

## Décisions (réponses de l'utilisateur, 2026-12-07)

- Pas de décision utilisateur nécessaire : piste de correction technique à appliquer (vérifiée par l'orchestrateur, 2026-12-07).

## Avancement

- 2026-12-07, **fait** (revérifié : `heroes.json` n'avait aucun héros dessiné à la main ; les packs sont toujours classés `tileset` pour scribble-dungeons, ce qui n'a plus d'importance puisque les héros passent par l'index des héros).
  - **Héros** (`heroes.mjs`) : Scribble Dungeons, 4 pions vus de dessus (`Characters/*_character.png` ; les `*_hand.png` sont de petites mains, pas des héros) ; Scribble Platformer Expansion, 8 bonshommes (4 « rondins » et 4 « blocs » avec visage, de profil ou de dessus). Sketch Desert n'a aucun personnage : il emprunte ceux de ses packs compatibles.
  - **Rôles** (`pack-roles.ts`) : Scribble Platformer Expansion (scie, sac en pièce, étoile et cadenas en gemmes, poterie, cactus, clôture, lanterne et obélisque en décor) ; scribble-dungeons gardait déjà dragon, coffre et décor (GB-048). Il n'a aucun objet ressemblant à une pièce : l'emplacement `coin` reste vide.
  - `TAG_FR` et la table de traduction connaissent `hand-drawn`, `sketch`, `farm`, `captain`, `old` pour l'affichage des étiquettes.
  - Résultat sur `/api/themes` : les thèmes Donjon (scribble-dungeons) et Château (scribble-platformer-expansion) ont un acteur, un ennemi et du décor du pack ; Désert (sketch-desert) reçoit les héros scribble.
