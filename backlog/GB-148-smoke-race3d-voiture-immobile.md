# GB-148 — Test de fumée race-3d : « la voiture n'a pas bougé » alors que le tour est compté

- **Type** : Technique · **Priorité** : Basse · **Statut** : prêt
- **Origine** : workflow 2026-12-09 (GB-145)

## Constat

Pendant `npm run smoke` sur la bibliothèque déployée, la section race3d échoue sur « the held keys moved the hero (0 -> 0) » et « held keys move the hero inside the iframe (0 -> 0) ». Dans la même section, le tour complet, les points de passage et le maintien sur la piste sont validés. La mesure du déplacement est donc sans doute prise trop tôt, pendant le compte à rebours, ou elle lit une position que race-3d ne remplit pas. Rien à voir avec GB-145 : race-3d n'a pas été modifié.

## Piste de correction

Dans `tools/smoke/smoke.mjs`, attendre `status === 'playing'` avant de mesurer le déplacement de race3d, ou mesurer la progression sur la piste (`race.progress`) au lieu de `player`. Vérifier aussi si l'échec est aléatoire sur une machine chargée.
