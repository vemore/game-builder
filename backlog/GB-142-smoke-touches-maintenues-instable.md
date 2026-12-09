# GB-142 — Test de fumée : « held keys move the hero inside the iframe » instable

- **Type** : Dette · **Priorité** : Basse · **Statut** : fait
- **Origine** : intégration de GB-100, 2026-12-09

## Constat

`npm run smoke` a échoué une fois sur `held keys move the hero inside the iframe (0 -> 2)` (le héros a bougé de 2 px seulement), puis est passé sans changement au second essai, avec la même bibliothèque. Seuil ou temporisation trop justes, sans lien avec GB-100.

## Piste de correction

Maintenir les touches plus longtemps ou attendre le déplacement par sondage (avec délai maximal) au lieu d'une durée fixe ; relancer la boucle plusieurs fois pour confirmer la stabilité.

## Réalisation

Cause trouvée : le crochet du studio envoie les touches une seule fois par postMessage ; un message arrivé avant que l'iframe n'écoute est perdu, le héros ne bouge pas (0 -> 2) et le sondage existant attendait en vain 10 s. `holdUntilMoved` (`tools/smoke/smoke.mjs`) redemande maintenant `hold` à chaque tour de sondage (idempotent). Smoke des jeux 2D relancé 6 fois sans échec. Remarque : le smoke complet échouait dans cet environnement pour deux raisons étrangères (quota disque de /tmp, voir TMPDIR ; thème 3D `city` absent de la bibliothèque du dépôt principal).
