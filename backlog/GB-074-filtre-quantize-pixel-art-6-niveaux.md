# GB-074 — Filtre quantize du pixel art (6 niveaux par canal) : dégradés et teintes grossiers en 2D

- **Type** : Amélioration · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow workflow 4 (2026-12-07)

## Constat

applyPhaserStyle dans templates/_shared/gb-style.js utilise addQuantize({ steps: [6, 6, 6, 1], dither: false }) pour le style pixel art. Tout dégradé ou teinte subtile de platformer-2d et topdown-2d est écrasé à 6 niveaux par canal : aplats, dérives de teinte (points olive sur ciel jaune), feuillages gris sur thèmes sombres. GB-055 n'a contourné le problème que pour le ciel du platformer par un tramage préalable, visiblement en damier.

## Piste de correction

Revoir le nombre de niveaux (8 réduirait le pas de moitié) ou activer le tramage ordonné du filtre, vérifier le rendu sur tous les thèmes et que les jeux déjà déployés (Combat utilise /vendor/gb-style.js) ne changent pas sans accord de l'utilisateur. Possibilité de sortir le ciel de la caméra filtrée.

## Décision (utilisateur, 2026-12-08)

Corriger partout, jeux existants compris (accord donné pour les jeux déployés, dont Combat). Nombre de niveaux et tramage choisis à l'œil sur tous les thèmes.

## Réalisé (2026-12-08)

Filtre pixel art à 24 niveaux par canal choisi à l'œil, docs mises à jour. Vérifié par captures de plusieurs thèmes et de Combat (inchangé).
