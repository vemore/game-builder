# GB-168 — Préparation du smoke : thèmes des scénarios fixes non vérifiés

- **Type** : Dette · **Priorité** : Basse · **Statut** : prêt
- **Origine** : workflow du 2026-12-11 (constat hors sujet)

## Constat

checkGameThemes ne couvre que la table GAMES. Les scénarios fixes (checkThemeSwitches, checkThemeViews, playArcadeKeyedHero avec le thème espace) échouent avec une erreur brute de l'assistant si la bibliothèque n'a pas leur thème.

## Piste de correction

Étendre la vérification aux thèmes fixes (space, desert, city, farm) ou faire sauter ces scénarios avec un message clair.
