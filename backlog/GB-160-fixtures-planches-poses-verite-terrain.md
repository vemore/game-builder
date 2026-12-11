# GB-160 — Fixtures de planches : le labeller de poses donne des réponses instables

- **Type** : Amélioration · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow 2026-12-09 (GB-120)

## Constat

Après l'assouplissement du prompt sheet-poses (GB-120), `sheets:check` donne des réponses différentes d'un passage à l'autre (knight-guy, classic-hero) et un saut probablement faux sur cat-idle et player-sprite. Aucune vérité terrain n'est enregistrée pour les fixtures.

## Piste de correction

Ajouter un fichier d'attentes par planche (lignes jump/hurt vraies ou null) et faire comparer `sheets:check` à ces attentes, avec plusieurs passages par planche.

## Résolution

Vérité terrain dans `apps/server/test/fixtures/sheets/expectations.json` (jump et hurt par planche : ligne, liste de lignes acceptables, `null` ou `"skip"`), décidée en regardant les planches de contact. Règles de comparaison dans `tools/sheet-poses-expect.mjs` (testées par `assets-tools/test/sheet-expectations.test.mjs`). `npm run sheets:check` fait N passes par planche (`--passes N`, 3 par défaut), signale les écarts, affiche un résumé et sort en code 1 en cas d'écart. Premier passage réel (2 passes, 18 appels) : 7 planches sur 10 conformes ; instables : cat-idle (saut faux une fois sur deux), old-hero et girl-adventurer (jump/hurt permutés entre les lignes 2 et 3, qui sont toutes deux plausibles, acceptées). Le défaut d'instabilité du labeller reste mesurable, mais n'est pas corrigé ici (prompt non modifié).
