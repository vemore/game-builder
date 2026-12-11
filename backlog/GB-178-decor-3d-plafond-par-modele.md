# GB-178 — Décor 3D : plafonner le nombre d'exemplaires d'un même grand modèle

- **Type** : Contenu · **Priorité** : Moyenne · **Statut** : prêt
- **Origine** : workflow GB-177 (constat)

## Constat

Avec un `decorCount` élevé, le moulin du village (poids 0.5) apparaît encore 3 à 4 fois dans un village ou une prairie ; dans les rues chaque bloc a un bâtiment, tiré au hasard.

## Piste de correction

Un nombre maximal par modèle remarquable (champ `max` dans `PackModelItem`, transmis dans l'emplacement), respecté par le tirage de `decor.js`.
