# GB-029 — L'assistant ne propose que Low-poly en 3D (cartoon-3d jamais offert)

- **Type** : Observation · **Priorité** : basse · **Statut** : fait
- **Origine** : workflow GB-022 (2026-12-07)

## Constat

À l'étape 3 (style visuel) pour Course 3D, seule la carte « Low-poly » est affichée, alors que les packs 3D sont surtout cartoon-3d (18 thèmes cartoon-3d contre 4 low-poly). Le style cartoon-3d n'est jamais offert à l'enfant.

## Piste de correction

Vérifier comment les options de style sont dérivées de l'index des packs et du gabarit. Si c'est voulu, clore ; sinon exposer cartoon-3d comme style. Question ouverte : est-ce voulu ?

## Décisions (réponses de l'utilisateur, 2026-12-07)

- Proposer « Cartoon 3D » comme style dans l'assistant, avec ses thèmes cartoon-3d. Le rendu (contour, bandes de couleur) est fait dans GB-037.

## Avancement (2026-12-07)

- Revérifié dans le code actuel : l'étape « Style » du catalogue (`packages/shared/src/wizard.ts`) propose déjà **Low-poly et Cartoon 3D** pour les deux genres 3D (Course 3D, Exploration 3D) et pour « Autre idée » en 3D, avec leurs clips de prévisualisation (`style-cartoon-3d-*`), et `GET /api/themes?dimension=3d&style=cartoon-3d` renvoie les 18 thèmes cartoon-3d. Un projet de test parcouru de bout en bout (3D, Course 3D, Cartoon 3D, thème Course, génération) donne bien `visualStyle: cartoon-3d` (à vérifier dans le navigateur). Le constat d'origine ne se reproduit plus.
- Ajouté pour qu'il ne revienne pas : tests de catalogue (`wizard.test.ts` : les deux styles pour chaque genre 3D) et de l'interface (`Wizard.test.tsx` : deux cartes en 3D, aucune carte 2D, choix de Cartoon 3D puis thèmes demandés avec `style: cartoon-3d`).
- Texte de la carte « Cartoon 3D » mis à jour (contour noir, ombres en bandes) ; le rendu est fait dans GB-037.
