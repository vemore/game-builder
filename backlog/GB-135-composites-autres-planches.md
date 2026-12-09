# GB-135 — Étendre les éléments composés aux autres planches

- **Type** : Contenu · **Priorité** : Basse · **Statut** : prêt
- **Origine** : relecture de GB-100, 2026-12-09

## Constat

Pico-8 City, RPG Urban, Tiny Town, Tiny Farm, Tiny Battle, Monochrome Pirates, 1-Bit Pack, Pixel Platformer et extensions, Pico-8 Platformer, Scribble Dungeons : seule Roguelike Modern City est passée par l'agent d'assemblage (GB-100).

## Piste de correction

Ajouter une entrée `SHEETS` par planche, lancer `compose-packs --dry-run --review`, puis faire passer les packs un à un (voir le recensement dans `packages/shared/src/pack-roles.ts`).
