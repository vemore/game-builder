# GB-138 — `reindex` du job de composition non annulable

- **Type** : Dette · **Priorité** : Basse · **Statut** : prêt
- **Origine** : relecture de GB-100, 2026-12-09

## Constat

`PackComposeJob.stop()` attend la boucle, qui peut attendre `reindex()` (`apps/server/src/app.ts`) : une réindexation complète, parfois plusieurs minutes. Elle n'est pas annulable et le fils n'est pas tué à `onClose` : un `docker stop` peut finir en SIGKILL et laisser un fils orphelin. Le garde-fou ne lit `_status.json` qu'au moment de l'appel : le bootstrap lancé juste après pourrait faire courir deux indexeurs sur les mêmes `*.tmp`. `reindex` n'a aucun test.

## Piste de correction

Passer le `signal` à `reindex` et tuer le fils à l'abandon ; verrou partagé avec le bootstrap ; test de `reindex` (spawn, une seule exécution).
