# GB-030 — Animations à images numérotées sans mot d'action non reconnues

- **Type** : Dette · **Priorité** : basse · **Statut** : fait
- **Origine** : workflow GB-022 (2026-12-07)

## Constat

La règle des images numérotées exige un mot d'action dans le nom ou le dossier, pour rejeter cloud1..8 ou bush1..4. Des animations réelles à deux images sont donc ratées : kenney-platformer-pack-redux Items/flagBlue1/2, flagGreen, flagRed ; kenney-jumper-pack Enemies/spikeball1/2 et sun1/2. Seulement 170 animations trouvées sur 5 packs de 128.

## Piste de correction

Liste blanche de noms animés (flag, torch, sun, spikeball, coin, water, lava) comptés comme `loop`, ou comparaison de pixels (`similarPose`) pour les groupes de 2 à 4 images de même taille. Vérifier avec les tests négatifs (cloud, bush, emote_dots) avant activation.

## Décisions (réponses de l'utilisateur, 2026-12-07)

- Pas de décision utilisateur nécessaire : piste de correction technique à appliquer (vérifiée par l'orchestrateur, 2026-12-07).

## Avancement

- 2026-12-07, **fait** (revérifié : le constat tenait, kenney-platformer-pack-redux `flagBlue1/2`, `torch1/2` et kenney-jumper-pack `spikeBall1/_2`, `sun1/2`, `gold_1..4` étaient toujours ratés). Choix : la liste blanche de noms plutôt que la comparaison de pixels (`groupAnimations` est pur et ne lit que les tailles).
  - `packages/shared/src/animations.ts` : un groupe numéroté sans mot d'action devient un `loop` quand son nom contient un des mots `flag`, `torch`, `sun`, `spikeball`, `sawblade`, `coin`, `gold`, `silver`, `bronze`, `water`, `lava`, `wingman` (mot entier, ou deux mots voisins collés : `spikeBall` = `spike` + `ball`), avec 8 images au plus. Les tailles sont comparées sur le plus grand côté (une pièce qui tourne devient étroite mais reste haute). Les autres garde-fous (numéros consécutifs depuis 0 ou 1, même dossier) sont inchangés.
  - Tests négatifs gardés (`animations.test.ts`) : `cloud1..8`, `bush1..4`, `treeSmall_green1..3`, `emote_dots1..3`, plus `flagpole`, `sunflower` (autres mots), trous dans les numéros, tailles très différentes, 9 images.
  - Mesuré sur la bibliothèque déployée : 170 -> 183 animations (6 packs) ; nouvelles : drapeaux bleu / vert / rouge / jaune et torche (platformer-pack-redux), pièces or / argent / bronze, boule à pointes, soleil, homme ailé (jumper-pack), lave et eau (block-pack, atlas). Contrôlé à l'oeil : ce sont de vraies animations.
  - `theme-slots.ts` : les mots collés comptent aussi (`spike-ball`, `wing-man`), `spikeball` et `wingman` sont des ennemis, `flag` du décor.
