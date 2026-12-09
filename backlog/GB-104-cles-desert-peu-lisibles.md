# GB-104 — Clés du Désert Shooter peu lisibles comme pièces en plateforme

- **Type** : Contenu · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow 2026-12-08

## Constat

La clé (tuile 201, 16x16) est dessinée à environ 24 x 10 px puis passée au filtre pixel art : sur capture elle se lit comme une petite tache rouge ou bleu-gris.

## Piste de correction

Décision du 2026-12-09 : agrandir les objets allongés. Pour un emplacement pièce ou gemme, mettre l'objet à l'échelle sur son plus grand côté (avec une taille d'affichage minimale) plutôt que sur sa largeur, pour tous les packs. Vérifier sur capture la clé du Désert Shooter et 2 ou 3 autres packs.

## Réalisation

- `fitPickup`, `pickupScale` et `contentBounds` dans `gb-anim.js` : un objet à ramasser est dimensionné d'après ses pixels visibles. Utilisé par les pièces du plateforme et les gemmes du top-down. Test unitaire, CONTRACTS.md à jour.
- Reste à voir dans le vrai Chrome : Regarder la clé du Désert et quelques pièces à l'échelle réelle ; une pièce dont la tuile a une marge (Pixel Platformer) paraît environ 1,5 fois plus grande.
