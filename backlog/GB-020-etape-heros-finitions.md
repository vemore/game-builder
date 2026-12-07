# GB-020 — Étape héros : finitions relevées en test réel

- **Type** : UX · **Priorité** : basse · **Statut** : prêt
- **Origine** : tests réels du 2026-12-06 (Chrome, conteneur déployé)

## Constat

Tests réels du 2026-12-06 :

- en 3D, la carte « Chercher en ligne » est masquée, mais la phrase d'introduction dit encore « dans la bibliothèque, trouvé en ligne, dessiné par le compagnon ou ton propre dessin » ;
- la bibliothèque 3D contient des noms en double (« Garçon en vert » ×2, « Homme en costume » ×2) ;
- la confirmation d'un héros en ligne affiche l'URL brute de la source.

## Piste de correction

Adapter l'introduction à la dimension, rendre les noms uniques (couleur, accessoire ou numéro), afficher « Image venue d'OpenGameArt, par <auteur> » avec un lien.

## Décisions (réponses de l'utilisateur, 2026-12-07)

- Pas de question ouverte : appliquer la piste de correction telle quelle.
