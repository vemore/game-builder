# GB-132 — Curseurs 3D sans effet selon la forme du monde (`worldLayout`)

- **Type** : UX · **Priorité** : Basse · **Statut** : prêt
- **Origine** : workflow 2026-12-09 (GB-117, GB-118)

## Constat

Selon `worldLayout`, certains curseurs d'`explore-3d` n'ont aucun effet : `hilliness` en rues de ville, `waterColor` hors île. GB-117 s'est limité à réécrire les explications (« sans effet dans les rues de ville », « visible seulement sur une île ») ; les curseurs restent affichés.

## Piste de correction

Masquer ou désactiver les paramètres inutiles selon `worldLayout` dans le panneau Régler (changement d'interface, et éventuellement un champ `visibleWhen` dans les gabarits).
