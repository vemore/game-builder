# GB-057 — Jeu en vue du dessus : les tuiles du thème choisi ne sont pas utilisées (Désert montre de l'herbe)

- **Type** : Bug · **Priorité** : Basse · **Statut** : prêt
- **Origine** : workflow tickets prêts (2026-12-07)

## Constat

Avec 2D + Aventure vue du dessus + Pixel art + Désert + héros de bibliothèque Renarde au nœud, le jeu créé affiche un monde d'herbe et d'arbres verts alors que la carte Désert de l'étape 4 montre un sol de sable. Les tuiles et le fond du jeu n'utilisent pas les groundTiles du pack du thème.

## Piste de correction

Vérifier si le gabarit topdown lit les groundTiles du thème (desert-shooter tile_0064 et tile_0065) avec repli sur l'herbe par défaut ; brancher le sol du pack dans le gabarit.

## Questions ouvertes

- Cause exacte à confirmer (gabarit ou génération des assets) ; lien avec GB-048 à vérifier.

## Décisions (réponses de l'utilisateur, 2026-12-07)

- Pas de décision utilisateur nécessaire : piste de correction technique à appliquer (vérifiée par l'orchestrateur, 2026-12-07).
