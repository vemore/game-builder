# GB-139 — Héros composé aussi posé comme décor ; vues des héros composés

- **Type** : Bug · **Priorité** : Basse · **Statut** : prêt
- **Origine** : relecture de GB-100, 2026-12-09

## Constat

L'ensemble `used` de `pickThemeSlots` ne connaît pas le slot héros : une voiture `roles: ['hero', 'decor']` choisie comme héros peut aussi être posée comme décor. Par ailleurs `assets-tools/src/lib/heroes.mjs` met en dur `['topdown']` pour les héros composés (`views` de l'élément est ignoré) : une voiture de profil (`facing: 'side'`) n'est donc proposée qu'en vue de dessus.

## Piste de correction

Ajouter le chemin du héros à `used` ; passer les vues du pack (ou `views` de l'élément) à `buildHeroes`.
