# GB-118 — Course 3D : même carte que l'exploration, aucun circuit

- **Type** : Fonctionnel · **Priorité** : Haute · **Statut** : prêt
- **Origine** : test rapide de l'utilisateur, 2026-12-09

## Constat

Le genre `race-3d` utilise le gabarit `explore-3d` : seul le mode héros change (`heroMode: vehicle`, vitesse et accélération). La carte est la même île que l'exploration : il n'y a ni piste, ni départ, ni arrivée, alors que l'enfant attend un circuit.

## Piste de correction

- Gabarit `race-3d` dédié (ou mode « circuit » d'`explore-3d` qui génère une autre carte) : piste fermée générée à partir d'une courbe (bords, ligne de départ), points de passage, nombre de tours, chronomètre et meilleur temps, retour sur la piste quand le véhicule en sort.
- Paramètres réglables sans IA : nombre de tours, forme ou longueur du circuit, vitesse ; décor du bord de piste tiré du thème (GB-117).
- Adversaires simples qui suivent la courbe : en option, dans un second temps.
- Aperçus de l'assistant, i18n, test de fumée (le véhicule avance sur la piste).
