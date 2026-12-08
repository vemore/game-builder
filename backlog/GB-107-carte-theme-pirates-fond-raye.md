# GB-107 — Carte du thème Pirates (pixel art, vue du dessus) : fond rayé violet, vert et blanc

- **Type** : Bug · **Priorité** : Basse · **Statut** : prêt
- **Origine** : workflow 2026-12-08

## Constat

À l'étape Thème, la carte Pirates montre des bandes verticales violet, vert pâle et blanc et des éléments grisés, alors que Ferme ou Désert sont corrects. Vu en Chromium headless sans police emoji, donc à confirmer.

## Piste de correction

Vérifier le pack et les tuiles du thème pirates en vue du dessus ; sol manquant ou couleur de repli dans `ThemeScene.tsx`.
