# GB-118 — Course 3D : même carte que l'exploration, aucun circuit

- **Type** : Fonctionnel · **Priorité** : Haute · **Statut** : fait
- **Origine** : test rapide de l'utilisateur, 2026-12-09

## Constat

Le genre `race-3d` utilise le gabarit `explore-3d` : seul le mode héros change (`heroMode: vehicle`, vitesse et accélération). La carte est la même île que l'exploration : il n'y a ni piste, ni départ, ni arrivée, alors que l'enfant attend un circuit.

## Piste de correction

- Gabarit `race-3d` dédié (ou mode « circuit » d'`explore-3d` qui génère une autre carte) : piste fermée générée à partir d'une courbe (bords, ligne de départ), points de passage, nombre de tours, chronomètre et meilleur temps, retour sur la piste quand le véhicule en sort.
- Paramètres réglables sans IA : nombre de tours, forme ou longueur du circuit, vitesse ; décor du bord de piste tiré du thème (GB-117).
- Adversaires simples qui suivent la courbe : en option, dans un second temps.
- Aperçus de l'assistant, i18n, test de fumée (le véhicule avance sur la piste).

## Réalisation

Fait :

- **Gabarit `race-3d` dédié** : circuit fermé généré (`track.js`) à partir de `trackShape` (oval, bean, twisty, random), `trackLength` (150 à 600), `trackWidth` (7 à 16) et `trackSeed`. Une garde de courbure et de séparation retire le tracé (jusqu'à 12 essais, un cercle en dernier recours). Vérifié pour chaque forme, trois longueurs et dix graines : fermé, sans croisement, rayon de virage d'au moins 9,6, écart d'au moins 18.
- **Règles de course** (`race.js`) : points de passage ordonnés et tours ; un tour ne compte que si la ligne de départ est franchie dans le bon sens avec tous les points de passage validés (ni raccourci ni téléportation) ; meilleur tour, temps total, compte à rebours, avertissement à contresens. Hors piste (`game.js`) : l'herbe ralentit de moitié, la voiture est remise sur la piste si elle reste dehors trop longtemps ou trop loin.
- Décor du thème le long de la piste, HUD FR/EN (puce « Temps restant »), assistant : `race-3d` a son propre gabarit et la règle `lives` n'est plus proposée. Huit modules 3D partagés restent identiques à ceux d'`explore-3d` (test `templates-3d-shared`).
- Tests : course de la ville pilotée en boucle fermée au smoke (tour 2/3, meilleur tour 18,8 s, 0 échantillon sur 310 hors piste), 4 nouveaux clips d'aperçu de règles de course.

Écarts :

- Le script d'aperçu `RACE_3D` (jambes de touches) vient d'une simulation de poursuite jetable : à refaire si la piste ou la physique de la voiture change.
- Un saut ne donne aucun crédit, la progression reprend à l'ancienne position (test dans `race3d-track.test.mjs`).
- Pas d'adversaires (option du ticket, second temps).

À voir dans le vrai Chrome : voir GB-115, sous-section GB-117 et GB-118.
