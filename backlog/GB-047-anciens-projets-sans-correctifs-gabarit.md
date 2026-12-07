# GB-047 — Les anciens projets ne reçoivent pas les correctifs de gabarit (heroColor ignoré sur explore-3d glTF)

- **Type** : Dette · **Priorité** : basse · **Statut** : fait
- **Origine** : workflow GB-022 (2026-12-07)

## Constat

Les projets créés avant un changement de gabarit gardent leur copie du code dans data/projects/<id>/game. Après GB-014, un ancien projet explore-3d avec héros glTF ignore heroColor (pas de tint.js), alors qu'un nouveau projet fonctionne. Ce sont des données de test, mais de vrais utilisateurs auraient une couleur de héros incohérente.

## Piste de correction

Proposer un moyen de rafraîchir les fichiers de gabarit d'un projet (en gardant params, assets.json et modifications de l'utilisateur), ou indiquer qu'il faut recréer les anciens projets de test. Question : quel périmètre de fusion ?

## Complément (workflow tickets prêts, 2026-12-07)

Exemple : test-gb027-b-1fa1, créé avant le déploiement de GB-034, garde la double charge de la première image d'animation. Acceptable en phase de test (recréer les projets) ; sinon prévoir un mécanisme de rafraîchissement.

## Décisions (réponses de l'utilisateur, 2026-12-07)

- Pas de mécanisme de mise à jour : tous les projets actuels sont des projets de test temporaires. Les supprimer des données déployées (`~/docker/game-builder/data/projects`) puis clore le ticket.

## Fait (2026-12-07)

Tous les projets déployés ont été supprimés, sauf « Combat » (`combat-9e8b`), gardé à la demande de l'utilisateur.
