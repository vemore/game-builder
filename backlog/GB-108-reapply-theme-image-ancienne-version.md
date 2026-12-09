# GB-108 — Changement de thème : une image posée par une ancienne version de l'index est prise pour un choix de l'enfant

- **Type** : Bug · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow 2026-12-08

## Constat

`reapplyTheme` (`apps/server/src/store/project-store.ts`) recalcule ce que l'ancien thème écrirait aujourd'hui et ne remplace que les emplacements identiques. Si l'index ou `PACK_ROLE_ITEMS` ont changé depuis la génération (ex. GB-066/067), l'ancienne image reste après un changement de thème. Constat par lecture du code, non reproduit.

## Piste de correction

Marquer dans `assets.json` les emplacements remplis par le thème (ex. `from: 'theme'`) et s'y fier, avec la comparaison actuelle en repli pour les anciens jeux.

## Réalisation

- Champ optionnel `from: 'theme'` dans `AssetSlotsFileSchema` ; `reapplyTheme` repeint les emplacements marqués et garde l'ancienne comparaison pour les jeux plus anciens. Test dans themes.test.ts.
- Reste à voir dans le vrai Chrome : rien de particulier.
