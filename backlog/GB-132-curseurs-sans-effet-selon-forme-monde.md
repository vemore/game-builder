# GB-132 — Curseurs 3D sans effet selon la forme du monde (`worldLayout`)

- **Type** : UX · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow 2026-12-09 (GB-117, GB-118)

## Constat

Selon `worldLayout`, certains curseurs d'`explore-3d` n'ont aucun effet : `hilliness` en rues de ville, `waterColor` hors île. GB-117 s'est limité à réécrire les explications (« sans effet dans les rues de ville », « visible seulement sur une île ») ; les curseurs restent affichés.

## Piste de correction

Masquer ou désactiver les paramètres inutiles selon `worldLayout` dans le panneau Régler (changement d'interface, et éventuellement un champ `visibleWhen` dans les gabarits).

## Réalisation

Nouveau champ optionnel `visibleWhen: { key, in: [valeurs] }` sur les paramètres (`ParamBase` de `packages/shared/src/game-config.ts`, helper `isParamVisible`). Le panneau Régler (`ParamsPanel.tsx`) masque un curseur dont la règle n'est pas satisfaite ; la valeur reste conservée et envoyée au jeu. `explore-3d` : `hilliness` visible pour `island`, `plain`, `walled` (masqué en `streets`), `waterColor` visible pour `island` seulement. `addMissingParams` (`game-refresh.ts`) donne la règle aux jeux créés avant, sans toucher aux valeurs. Tests : `packages/shared/src/game-config.test.ts`, `ParamsPanel.test.tsx` (le curseur apparaît quand la forme change), `game-refresh.test.ts`. Docs : CONTRACTS (paragraphe `game.config.json`).
