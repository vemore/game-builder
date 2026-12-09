# GB-139 — Héros composé aussi posé comme décor ; vues des héros composés

- **Type** : Bug · **Priorité** : Basse · **Statut** : fait
- **Origine** : relecture de GB-100, 2026-12-09

## Constat

L'ensemble `used` de `pickThemeSlots` ne connaît pas le slot héros : une voiture `roles: ['hero', 'decor']` choisie comme héros peut aussi être posée comme décor. Par ailleurs `assets-tools/src/lib/heroes.mjs` met en dur `['topdown']` pour les héros composés (`views` de l'élément est ignoré) : une voiture de profil (`facing: 'side'`) n'est donc proposée qu'en vue de dessus.

## Piste de correction

Ajouter le chemin du héros à `used` ; passer les vues du pack (ou `views` de l'élément) à `buildHeroes`.

## Réalisation

Fait (2026-12-09) :

- Le chemin du héros entre dans l'ensemble `used` de `pickThemeSlots` : `ThemeSlotSource.taken` (chemins de bibliothèque déjà pris par des emplacements que la fonction ne remplit pas). `ProjectStore` le calcule depuis le slot `hero` de `assets.json` (`takenPaths`, à la génération et au changement de thème) et l'aperçu de thème y met l'acteur de la scène. Une voiture choisie comme héros n'est donc plus posée comme décor.
- Vues des héros composés : `buildHeroes` lit déjà les `views` de l'élément ; il reçoit en plus les vues de jeu du pack (`side` / `topdown` de sa classification, passées par `index.mjs`) quand l'élément n'en donne pas, puis `topdown` en dernier recours. Pour proposer une voiture de profil dans un jeu `side`, on met `views: ['side']` (ou les deux) sur l'élément ou on laisse le pack les déclarer. Aucune voiture de Roguelike Modern City ne change (pack `topdown`).
- Tests : `theme-slots-composites.test.ts` (héros écarté du décor, aperçu), `heroes.test.mjs` (vues de l'élément, du pack, repli). Docs : CONTRACTS I.8 et section G, commentaire de `CompositeElement.views`.
