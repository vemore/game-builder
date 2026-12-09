# GB-120 — Le labeller de poses ne nomme aucune ligne sur la plupart des planches de test

- **Type** : Amélioration · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow 2026-12-09 (GB-113)

## Constat

Lors de la première exécution de `npm run sheets:check` (GB-113), 9 des 10 planches de test qui avaient des lignes candidates ont reçu null pour walk, jump et hurt (old-hero, girl-adventurer, player-sprite...). Seules classic-hero-and-baddies et knight-guy ont reçu une réponse. Le labeller est peut-être trop prudent, ou ces planches n'ont pas de ligne jump ou hurt.

## Piste de correction

Regarder à l'œil si ces planches ont vraiment ces lignes. Si oui, ajuster le prompt de sheet-poses et relancer `npm run sheets:check`.

## Réalisation

Planches regardées à l'œil : old-hero et girl-adventurer ont bien des lignes de saut (parachute, corps tendu) et de coup reçu (allongé) ; egyptian-rpg, miss-princess, cat-idle montrent surtout attente et marche. Le prompt `sheet-poses` (FR et EN) était trop prudent (« seulement si tu es presque sûr ») : il demande maintenant la ligne qui ressemble nettement à un saut ou à un coup reçu même sans titre, et `null` si toutes les lignes ressemblent à la ligne 0 ou à une attaque. `npm run sheets:check` relancé : old-hero et girl-adventurer reçoivent maintenant saut et hurt, classic-hero et knight-guy toujours des réponses. Résultats variables d'un passage à l'autre et quelques réponses discutables (cat-idle, player-sprite : saut sur la ligne 0 ou 2, probablement faux positif). À surveiller ; non résolu à 100 %.
