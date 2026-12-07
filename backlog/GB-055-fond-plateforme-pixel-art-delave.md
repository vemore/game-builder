# GB-055 — Fond du platformer pixel art délavé (collines peu contrastées, bandes de 8 px)

- **Type** : UX · **Priorité** : Basse · **Statut** : prêt
- **Origine** : workflow tickets prêts (2026-12-07)

## Constat

Dans le gabarit platformer-2d en style pixel art, drawHills mélange et éclaircit les couleurs du ciel et du sol. Avec les couleurs par défaut (#8fd3ff, #5cc15a) les collines sont d'un bleu-vert pâle sur un dégradé de ciel très pâle. La crête en escalier de 8 px donne des bandes horizontales ; un testeur navigateur y a vu des couleurs délavées et des traînées bleu pâle. Touche tous les jeux platformer pixel art, thématiques ou non.

## Piste de correction

Contraster davantage les collines (mélange plus saturé ou plus sombre), limiter l'éclaircissement du ciel en pixel art, éventuellement dériver la palette du thème. Vérifier à l'œil dans les trois styles.

## Questions ouvertes

- Quelle palette cible ? Dériver du thème ou rester fixe ?

## Décisions (réponses de l'utilisateur, 2026-12-07)

- Le fond (ciel, collines) prend la palette du thème choisi, avec plus de contraste. Vérifier à l'œil dans les trois styles 2D.
