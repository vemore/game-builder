# GB-120 — Le labeller de poses ne nomme aucune ligne sur la plupart des planches de test

- **Type** : Amélioration · **Priorité** : Basse · **Statut** : prêt
- **Origine** : workflow 2026-12-09 (GB-113)

## Constat

Lors de la première exécution de `npm run sheets:check` (GB-113), 9 des 10 planches de test qui avaient des lignes candidates ont reçu null pour walk, jump et hurt (old-hero, girl-adventurer, player-sprite...). Seules classic-hero-and-baddies et knight-guy ont reçu une réponse. Le labeller est peut-être trop prudent, ou ces planches n'ont pas de ligne jump ou hurt.

## Piste de correction

Regarder à l'œil si ces planches ont vraiment ces lignes. Si oui, ajuster le prompt de sheet-poses et relancer `npm run sheets:check`.
