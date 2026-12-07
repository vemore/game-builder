# GB-050 — Mots du glossaire encore inaccessibles au clavier dans d'autres boutons

- **Type** : Accessibilité · **Priorité** : basse · **Statut** : à affiner
- **Origine** : workflow petits tickets (2026-12-07)

## Constat

GB-018 a réglé le cas des cartes de choix, mais plusieurs endroits imbriquent encore `GlossaryText` (un simple `span` non focusable) dans des boutons : choix `chip-btn` des étapes Idée (`IdeaSteps`), `ProjectCard`, suggestions du `ChatPanel`, `HistoryTimeline` et `ParamsPanel`. Le mot du glossaire n'y est pas atteignable au clavier.

## Piste de correction

Appliquer le même motif que GB-018 (conteneur non-bouton plus vrai bouton) ou retirer les mots du glossaire de ces boutons.

## Questions ouvertes

- Faut-il garder les mots du glossaire dans tous ces endroits, ou seulement dans certains ?
