# GB-124 — Jobs de fond bloqués par un tour détaché sans client

- **Type** : Dette · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow 2026-12-09 (GB-116)

## Constat

`ChatService.hasAnyTurn()` reste vrai tant qu'un tour existe, y compris un tour détaché en file d'attente du quota sans aucun client. Les `busy` de `app.ts` (classement des packs par vision, assemblage des éléments composés, étiquetage des poses de feuilles) attendaient donc derrière un tour qui ne fait rien tant que le garde-fou n'ouvre pas, et qui peut rester ainsi des heures.

## Piste de correction

`hasAnyTurn()` reste vrai tant qu'un tour détaché existe (notamment en file d'attente quota sans personne), donc le classement des packs par vision et les poses de sheets attendent.

## Réalisation

Fait le 2026-12-09 (branche `wf/gb-turns`).

- `ChatService.blocksBackgroundJobs()` : faux pour un tour en pause quota (`Turn.quotaWaiting`) sans abonné, vrai pour tout autre tour (en cours, en attente avant la vérification du quota, ou regardé par un client). Les trois `busy` de `app.ts` l'utilisent ; `hasAnyTurn()` reste inchangé (tous les tours).
- Le `TurnFeed` prévient le service quand le nombre d'abonnés change (`onWatchersChange`), ce qui sert aussi à GB-126.
- Tests : `chat-reattach.test.ts` (client attaché puis parti, tour en cours sans client qui bloque, reprise après ouverture du quota). CONTRACTS.md à jour.
