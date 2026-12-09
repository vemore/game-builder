# GB-130 — Crochet de test `/vendor` : `hold()` s'ajoute aux touches maintenues

- **Type** : Documentation · **Priorité** : Basse · **Statut** : prêt
- **Origine** : workflow 2026-12-09 (GB-117, GB-118)

## Constat

`window.__gbtest.hold()` ajoute des touches à celles déjà maintenues ; seul `setKeys` remplace l'ensemble. C'est facile à mal utiliser pour piloter un véhicule en boucle fermée (rencontré pendant GB-118). `setKeys` n'est pas documenté dans `docs/CONTRACTS.md` section J.

## Piste de correction

Documenter `setKeys` dans CONTRACTS J et garder le crochet côté studio (postMessage) à la même surface.
