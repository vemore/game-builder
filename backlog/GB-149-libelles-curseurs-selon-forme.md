# GB-149 — Libellés des curseurs qui changent selon la forme de carte ou du monde

- **Type** : UX · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow 2026-12-09 (GB-145)

## Constat

GB-145 a rendu neutres les libellés de topdown-2d (« Couleur du sol », « Obstacles ») : les explications décrivent chaque forme, mais le libellé reste le même pour toutes. `pondCount` reste affiché alors qu'il est sans effet hors prairie et dunes. Même besoin que GB-132 pour explore-3d.

## Piste de correction

Ajouter aux paramètres un libellé ou une visibilité qui dépend d'un autre paramètre (par exemple `labelKeyWhen` / `visibleWhen` sur `mapLayout`), et le traiter avec GB-132.

## Résolution

Nouveau champ optionnel `labelKeyWhen: { key, labels: { valeur: clé i18n } }` (helper `paramLabelKey`, `packages/shared/src/game-config.ts`), utilisé par `ParamsPanel`, repris par `addMissingParams` pour les anciens jeux. `topdown-2d` : `pondCount` masqué hors prairie et dunes (`visibleWhen`, mécanisme de GB-132), `obstacleCount` change de libellé selon `mapLayout` (arbres et rochers, objets de la ville, cactus, astéroïdes, caisses ; les autres formes gardent « Obstacles »). Textes FR/EN dans `templates/topdown-2d/locales`, `npm run i18n:templates`. explore-3d était déjà traité par GB-132. L'assistant de création ne montre pas de curseurs : seul le panneau Régler est concerné. Docs : CONTRACTS.
