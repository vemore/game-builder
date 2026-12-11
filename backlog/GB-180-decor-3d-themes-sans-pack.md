# GB-180 — Thèmes 3D ferme, désert et bonbons absents des captures

- **Type** : Outillage · **Priorité** : Basse · **Statut** : prêt
- **Origine** : workflow GB-177 (constat)

## Constat

`farm`, `desert` et `candy` n'ont pas d'entrée de thème 3D dans `packs.json` : `npm run smoke:3d-themes` ne les capture pas (testés seulement avec un banc temporaire). Ils reçoivent maintenant leur décor des packs empruntés (`modelOnlyTheme`).

## Piste de correction

Faire proposer ces thèmes par l'outil de capture (et vérifier qu'ils sont offerts par l'assistant pour les jeux 3D).
