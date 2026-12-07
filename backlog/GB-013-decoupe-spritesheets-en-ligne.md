# GB-013 — Découper en images d'animation les planches de sprites téléchargées en ligne

- **Type** : Fonctionnel · **Priorité** : basse · **Statut** : prêt
- **Origine** : constat remonté par un agent pendant le traitement de GB-001 à GB-007 (2026-12-06)

## Constat

Une planche de sprites CC0 téléchargée en ligne (GB-002) est utilisée comme une seule image fixe : le héros ne s'anime pas.

## Piste de correction

Ajouter une étape de découpe après le téléchargement : détection de grille côté serveur, ou découpe faite par le compagnon en code.

## Avancement (2026-12-06, tests réels)

Fait pendant les tests réels de récupération d'assets (commits 7ecfb5d, 14baf92) : découpe côté serveur des planches PNG (fond uni ou grille retiré, formes détectées, cycle de marche = suite de poses semblables), refus des bannières, scènes et atlas, aperçu animé dans la confirmation du héros. Vérifié en direct sur Gum Bot, Classic Hero et Icy Tower Fairy.

Reste :

- seule la meilleure rangée est utilisée : pas d'animation de saut ni de dégât ;
- un zip d'images séparées (`Idle (1).png`, `Walk (1).png`…) ne donne qu'une image fixe ;
- les pages en JPEG, GIF ou WebP ne sont plus proposées (pas de décodeur) ;
- les seuils de ressemblance ne sont calibrés que sur trois planches réelles.

## Décisions (réponses de l'utilisateur, 2026-12-07)

Traiter les trois points restants :

- utiliser les autres rangées de la planche pour les animations de saut et de dégât ;
- reconnaître un zip d'images séparées (`Idle (1).png`, `Walk (1).png`…) comme des animations (mutualiser avec l'étape 4 de GB-022) ;
- ajouter des décodeurs JPEG, GIF et WebP pour proposer à nouveau ces pages.

Au passage, élargir le jeu de planches réelles qui calibre les seuils de ressemblance.
