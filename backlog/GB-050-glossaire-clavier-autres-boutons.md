# GB-050 — Mots du glossaire encore inaccessibles au clavier dans d'autres boutons

- **Type** : Accessibilité · **Priorité** : basse · **Statut** : fait
- **Origine** : workflow petits tickets (2026-12-07)

## Constat

GB-018 a réglé le cas des cartes de choix, mais plusieurs endroits imbriquent encore `GlossaryText` (un simple `span` non focusable) dans des boutons : choix `chip-btn` des étapes Idée (`IdeaSteps`), `ProjectCard`, suggestions du `ChatPanel`, `HistoryTimeline` et `ParamsPanel`. Le mot du glossaire n'y est pas atteignable au clavier.

## Piste de correction

Appliquer le même motif que GB-018 (conteneur non-bouton plus vrai bouton) ou retirer les mots du glossaire de ces boutons.

## Décision (utilisateur, 2026-12-08)

Retirer les mots du glossaire de tous ces boutons (`IdeaSteps`, `ProjectCard`, suggestions du `ChatPanel`, `HistoryTimeline`, `ParamsPanel`) : texte simple à la place. Les mots placés hors d'un bouton restent.

## Réalisé (2026-12-08)

Les mots du glossaire ne sont plus dans les boutons (IdeaSteps, ProjectCard, suggestions du chat, frise, panneau Régler) ; le helper du test de couverture ignore le texte des boutons et liens. Vérifié par les tests web et par Playwright (0 mot de glossaire dans un bouton, FR et EN, clavier OK).
