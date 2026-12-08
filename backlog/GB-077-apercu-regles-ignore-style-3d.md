# GB-077 — L'aperçu de l'étape Règles ignore le style 3D choisi

- **Type** : Bug · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow workflow 4 (2026-12-07)

## Constat

Dans l'assistant du studio, les aperçus de l'étape 6 (règles) montrent des scènes low-poly sans contour même quand Cartoon 3D est choisi, alors que le clip des étapes précédentes montre bien le contour.

## Piste de correction

Utiliser le clip d'aperçu du style sélectionné à l'étape Règles.

## Réalisé

`previewFor(..., style?)` renvoie `<clip règle>-cartoon-3d` pour la scène 3D en style cartoon-3d ; cinq nouveaux clips `rule-*-3d-cartoon-3d` (scénarios, `PREVIEW_CLIP_IDS`, option `--out` du recorder, Wizard et GamePlaceholder passent le style, CONTRACTS section H). Enregistrés et relus image par image : contour visible, règle visible, aucun texte. Test unitaire du mapping. Non vérifié en navigateur : le passage du style dans le Wizard (typecheck et test seulement).
