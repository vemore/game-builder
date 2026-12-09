# GB-158 — Tester l'attente du verrou d'indexation par l'amorçage du conteneur

- **Type** : Dette · **Priorité** : Basse · **Statut** : prêt
- **Origine** : workflow 2026-12-09 (GB-138)

## Constat

`bootstrapAssets` (`deploy/start.mjs`) attend maintenant `_index.lock` avant de télécharger, mais aucun test ne le couvre (le téléchargement n'est pas simulable simplement) ; le verrou lui-même et `createIndexer` sont testés.

## Piste de correction

Injecter les commandes download/index dans `bootstrapAssets` (paramètre `run`) pour tester : verrou tenu par un autre pid vivant, attente ; libération, exécution et verrou relâché.
