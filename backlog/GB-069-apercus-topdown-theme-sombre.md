# GB-069 — Aperçus de l'assistant : sol rouge sombre (Donjon) et gris (Scifi) en vue du dessus, moins engageants que l'ancienne herbe

- **Type** : UX · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow workflow 4 (2026-12-07)

## Constat

Les scénarios de tools/previews/scenarios.mjs utilisent les thèmes dungeon et scifi pour la vue du dessus. Les jeux prenant la tuile et la couleur de sol de leur thème, les cartes d'aperçu n'affichent plus un monde vert vif.

## Piste de correction

Utiliser un thème plus accueillant pour les scénarios top-down (ferme en pixel art, par exemple) et réenregistrer avec previews:record --assets <bibliothèque complète>.

## Décision (utilisateur, 2026-12-08)

Thème Ferme pour les aperçus en vue du dessus en pixel art ; pour les autres styles, le thème clair le plus proche, choisi à l'œil. Réenregistrer les clips.

## Réalisé (2026-12-08)

Aperçus top-down sur scènes claires (Ferme, Animaux, prairie par défaut), `groundTiles: []` pour Tiny Farm, sol vert de repli dans les cartes de thème. Vérifié par captures Playwright de l'assistant et re-enregistrement des clips.
