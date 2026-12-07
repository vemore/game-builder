# GB-069 — Aperçus de l'assistant : sol rouge sombre (Donjon) et gris (Scifi) en vue du dessus, moins engageants que l'ancienne herbe

- **Type** : UX · **Priorité** : Basse · **Statut** : à affiner
- **Origine** : workflow workflow 4 (2026-12-07)

## Constat

Les scénarios de tools/previews/scenarios.mjs utilisent les thèmes dungeon et scifi pour la vue du dessus. Les jeux prenant la tuile et la couleur de sol de leur thème, les cartes d'aperçu n'affichent plus un monde vert vif.

## Piste de correction

Utiliser un thème plus accueillant pour les scénarios top-down (ferme en pixel art, par exemple) et réenregistrer avec previews:record --assets <bibliothèque complète>.

## Questions ouvertes

- Quel thème pour les aperçus ?
