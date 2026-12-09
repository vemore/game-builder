# GB-149 — Libellés des curseurs qui changent selon la forme de carte ou du monde

- **Type** : UX · **Priorité** : Basse · **Statut** : prêt
- **Origine** : workflow 2026-12-09 (GB-145)

## Constat

GB-145 a rendu neutres les libellés de topdown-2d (« Couleur du sol », « Obstacles ») : les explications décrivent chaque forme, mais le libellé reste le même pour toutes. `pondCount` reste affiché alors qu'il est sans effet hors prairie et dunes. Même besoin que GB-132 pour explore-3d.

## Piste de correction

Ajouter aux paramètres un libellé ou une visibilité qui dépend d'un autre paramètre (par exemple `labelKeyWhen` / `visibleWhen` sur `mapLayout`), et le traiter avec GB-132.
