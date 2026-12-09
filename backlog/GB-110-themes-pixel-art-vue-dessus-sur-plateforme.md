# GB-110 — Thèmes pixel art à vue du dessus seule (Désert, Ville, Château, Donjon, Pirates) acceptés sur un plateforme

- **Type** : Incohérence · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow 2026-12-08

## Constat

`/api/themes?style=pixel-art` donne ces thèmes avec `views: ['topdown']` seulement, mais l'API les accepte sur un jeu de plateforme, généré avec des tuiles de vue du dessus (décor sans tuiles de sol de côté).

## Piste de correction

Décision du 2026-12-09 : aller plus loin que le filtrage. Le premier choix de l'assistant propose **« 2D de côté »**, **« 2D vue du dessus »** et **« 3D »** au lieu de 2D / 3D.

- La vue choisie filtre ensuite les genres (plateforme et course de côté d'un côté ; aventure, labyrinthe et tir en vue du dessus de l'autre), les styles, les thèmes (`views` de `/api/themes`) et les héros.
- L'API refuse (400) un thème dont `views` ne contient pas la vue du genre.
- Mettre à jour SPEC.md, CONTRACTS.md, les aperçus et les clés i18n. Le champ `dimension` des projets existants reste valide (la vue se déduit du genre).

## Réalisation

Fait le 2026-12-09 (branche `wf/gb-110-098` fusionnée dans `main`).

- **Premier choix = la vue** : l'étape `view` (2D de côté, 2D vue du dessus, 3D) remplace le choix 2D / 3D. `dimension` est désormais dérivée côté serveur (`dimensionOfView`). Nouveau `packages/shared/src/views.ts` (`viewOf`, `viewsFor`, `dimensionOfView`, `withDerivedDimension`).
- **Filtrage** : genres, styles, thèmes, héros, aperçus et « Le sais-tu ? » suivent la vue. L'arcade est proposée dans les deux vues 2D, « Autre idée » dans toutes. `GET /api/themes` et `GET /api/heroes` acceptent `view`.
- **Refus** : un thème sans images dans la vue du jeu donne 400 `errors:theme_view_mismatch` (`errors:theme_unavailable` si le style n'a aucun thème de ce genre). `ThemeCatalog.availability` renvoie `ok`, `no_style` ou `wrong_view`.
- **Projets existants** : pas de migration, la vue se déduit du genre et de la dimension. Un ancien projet arcade ou « Autre idée » 2D sans vue accepte les deux vues 2D. À la génération, un thème devenu incompatible est retiré.
- **Tests** : 966 tests verts, `previews:check` vert (44 aperçus), smoke avec les nouvelles phases (refus 400, trois cartes de vue, filtrage en vue du dessus).

### Écarts

- Les genres prévus par la décision (course de côté, labyrinthe, tir en vue du dessus) n'existent pas : chaque vue n'a que son genre plus l'arcade. Voir [GB-127](GB-127-nouveaux-genres-par-vue.md).
- Un nouveau fait f4 a été ajouté au lieu d'en remplacer un.
- `ProjectStore.setSlot` ne vérifie pas que le héros convient à la vue du jeu. Voir [GB-128](GB-128-set-slot-hero-pas-verifie-vue.md).

### À voir dans le vrai Chrome

Voir la sous-section GB-110 et GB-098 de [GB-115](GB-115-tests-chrome-manquants.md).
