# GB-138 — `reindex` du job de composition non annulable

- **Type** : Dette · **Priorité** : Basse · **Statut** : fait
- **Origine** : relecture de GB-100, 2026-12-09

## Constat

`PackComposeJob.stop()` attend la boucle, qui peut attendre `reindex()` (`apps/server/src/app.ts`) : une réindexation complète, parfois plusieurs minutes. Elle n'est pas annulable et le fils n'est pas tué à `onClose` : un `docker stop` peut finir en SIGKILL et laisser un fils orphelin. Le garde-fou ne lit `_status.json` qu'au moment de l'appel : le bootstrap lancé juste après pourrait faire courir deux indexeurs sur les mêmes `*.tmp`. `reindex` n'a aucun test.

## Piste de correction

Passer le `signal` à `reindex` et tuer le fils à l'abandon ; verrou partagé avec le bootstrap ; test de `reindex` (spawn, une seule exécution).

## Réalisation

Fait (2026-12-09) :

- `reindex` reçoit le `signal` du job (`PackComposeJob.step` le lui passe) : à l'arrêt du serveur (`onClose` -> `composeJob.stop()`), le fils est tué (SIGTERM, puis SIGKILL après 5 s) et le verrou est libéré. La logique sort de `app.ts` vers `apps/server/src/assets/run-indexer.ts` (`createIndexer` : une seule exécution à la fois, refus pendant l'amorçage).
- Verrou partagé `data/assets/_index.lock` (`apps/server/src/assets/index-lock.ts`, chargeable en Node simple) : l'amorçage du conteneur (`deploy/start.mjs`, téléchargement puis indexation) l'attend, l'indexeur du serveur et `compose-packs --reindex` l'essaient et abandonnent s'il est pris. Un verrou est périmé si son processus a disparu, si c'est notre propre pid (ancienne vie du processus : l'amorçage est le pid 1 du conteneur) ou après 6 h.
- Tests : `apps/server/test/run-indexer.test.ts` (7 tests : verrou exclusif et périmé, une seule exécution, refus pendant l'amorçage ou verrou tenu, échec, fils qui ignore SIGTERM tué à l'abandon, signal déjà levé) et un test de `pack-compose.test.ts` (l'arrêt du job annule le reindex). Docs : CONTRACTS I.3 et I.8, CLAUDE.md, deploy/README.md.
- Non vérifié : l'attente du verrou par `bootstrapAssets` n'a pas de test (le téléchargement n'est pas simulable simplement) ; `deploy/start.mjs` charge `index-lock.ts` par le retrait de types de Node 24, comme assets-tools le fait pour `packages/shared`.
