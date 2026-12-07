# GB-045 — Planche à plusieurs personnages : un ennemi peut être pris pour le walk du héros

- **Type** : Bug · **Priorité** : basse · **Statut** : fait
- **Origine** : workflow GB-022 (2026-12-07)

## Constat

Pour classic-hero-and-baddies-pack (« Standard sprites upd.png »), la plus longue suite de poses similaires est un ennemi (6 poses rouges) : le héros téléchargé est l'ennemi. La règle de la plus longue suite ne sait pas quel personnage est le héros.

## Piste de correction

Noter les suites d'une planche (préférer celle qui a aussi des lignes idle/jump proches) ou demander au modèle (déjà appelé au téléchargement pour les planches à plusieurs lignes) quelle ligne est le walk du héros, pas seulement jump et hurt.

## Décisions (réponses de l'utilisateur, 2026-12-07)

- Pas de décision utilisateur nécessaire : piste de correction technique à appliquer (vérifiée par l'orchestrateur, 2026-12-07).

## Avancement (2026-12-07)

- Le constat tenait : pour classic-hero-and-baddies-pack, le walk était l'ennemi rouge (6 poses). Fixture réelle : `classic-hero-and-baddies.png`.
- Correctif, deux niveaux. (1) Géométrique (`heroWalkRun`) : les poses sont regroupées par couleur (histogramme >= 0,7 avec la première pose du groupe, dans l'ordre de lecture) ; le héros est le groupe qui a le plus de poses, la première pose de la planche comptant 1,5 fois ; si la plus longue suite appartient à un autre groupe, la plus longue suite du héros la remplace (2 poses ou plus, poses contiguës). Le test « catalogue » utilise toujours la plus longue suite. Le héros vert de 10x14 était refusé comme « trop petit » : le seuil devient côté long < 12 ou côté court < 8. (2) Le modèle (appelé au téléchargement) peut aussi nommer la ligne du walk (`walk` dans la réponse JSON de `sheet-poses`, `applyPoses`) quand la ligne 0 n'en est pas un : sur cette planche, la géométrie donne la ligne d'attente du héros (4 poses de face/profil) alors que la ligne « MOVEMENT » est le vrai walk.
- Non vérifié en vrai : l'appel du modèle (testé avec un faux exécuteur seulement).
