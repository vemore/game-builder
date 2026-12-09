# GB-098 — Aucune interface pour changer le thème d'un jeu déjà généré

- **Type** : Fonctionnel · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow 2026-12-08

## Constat

GB-070 réapplique le thème côté serveur (`POST /api/projects/:id/wizard`), mais `StudioPage.tsx` n'affiche le Wizard que sans config et l'onglet Régler n'a que le style visuel : un enfant ne peut pas y accéder. Si une interface est ajoutée, elle devra appeler `reloadGame()` (`Wizard.onProjectChange` ne recharge pas l'iframe).

## Piste de correction

Décision du 2026-12-09 :

- ajouter le choix du thème dans « L'ambiance » du panneau Régler (mêmes cartes et mêmes aperçus que l'étape Thème de l'assistant, filtrés par style et par vue), qui appelle la réapplication de GB-070 puis `reloadGame()` ;
- le compagnon peut aussi changer le thème quand l'enfant le lui demande (outil appelant le même service).

## Réalisation

Fait le 2026-12-09 (branche `wf/gb-110-098` fusionnée dans `main`, avec GB-110).

- **Panneau Régler > L'ambiance** : `ThemePicker` (cartes `ChoiceCard` et `ThemeCards`, mêmes aperçus que l'assistant, filtrés par style et par vue) qui appelle l'étape `theme` de `POST /wizard` (réapplication GB-070, une seule étape d'historique), puis `reloadGame`, rafraîchissement de la config et toast. Un thème inventé avec description déclenche une génération.
- **Jeu « Autre idée » construit** : le changement passe par le compagnon (message dans le chat).
- **Compagnon** : outils `list_themes` et `set_theme` via `ProjectStore.applyThemeInTurn` (validés ou annulés avec le tour, contexte de thème rafraîchi, section « theme » du prompt système FR/EN, outil de modification refusé en mode avancé sans plan validé).
- **Réparation automatique** : la passe de réparation relit le projet et voit le thème choisi par `set_theme`.
- **Curseurs non enregistrés** : `ParamsPanel` les enregistre (`flush`) avant un changement de thème.
- **Tests** : 966 tests verts, smoke : changement de thème sur un jeu de plateforme (ignoré si la bibliothèque a moins de deux thèmes), en vue du dessus et en 3D (l'iframe se recharge, `assets.json` change, aucune erreur de jeu).

### Écarts

- Pas de panneau de thème pour un jeu `arcade-canvas` : le thème n'y change rien de visible (documenté dans SPEC.md).
- Si une sauvegarde de curseurs est déjà en cours, `flush` n'attend pas : elle peut se terminer après le changement de thème.
- Pas de test unitaire de `StudioPage` (aucun n'existe) : `onThemeChanged` vers `reloadGame` est couvert par le smoke.
- Pas de test du refus de `set_theme` en mode avancé sans plan (le crochet du SDK n'a pas de banc de test) ; `SET_THEME_TOOL` est vérifié dans `MODIFYING_TOOLS`.

### À voir dans le vrai Chrome

Voir la sous-section GB-110 et GB-098 de [GB-115](GB-115-tests-chrome-manquants.md).
