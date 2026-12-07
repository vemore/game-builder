# GB-030 — Animations à images numérotées sans mot d'action non reconnues

- **Type** : Dette · **Priorité** : basse · **Statut** : prêt
- **Origine** : workflow GB-022 (2026-12-07)

## Constat

La règle des images numérotées exige un mot d'action dans le nom ou le dossier, pour rejeter cloud1..8 ou bush1..4. Des animations réelles à deux images sont donc ratées : kenney-platformer-pack-redux Items/flagBlue1/2, flagGreen, flagRed ; kenney-jumper-pack Enemies/spikeball1/2 et sun1/2. Seulement 170 animations trouvées sur 5 packs de 128.

## Piste de correction

Liste blanche de noms animés (flag, torch, sun, spikeball, coin, water, lava) comptés comme `loop`, ou comparaison de pixels (`similarPose`) pour les groupes de 2 à 4 images de même taille. Vérifier avec les tests négatifs (cloud, bush, emote_dots) avant activation.

## Décisions (réponses de l'utilisateur, 2026-12-07)

- Pas de décision utilisateur nécessaire : piste de correction technique à appliquer (vérifiée par l'orchestrateur, 2026-12-07).
