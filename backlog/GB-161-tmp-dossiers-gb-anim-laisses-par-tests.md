# GB-161 — /tmp encombré de dossiers gb-anim-* laissés par les tests

- **Type** : Dette · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow 2026-12-09 (GB-142)

## Constat

Des centaines de dossiers `/tmp/gb-anim-*` subsistent (tests d'assets-tools), et le quota disque de /tmp atteint a fait échouer le smoke avec une erreur -122 (EDQUOT) en HTTP 500 sans message clair.

## Piste de correction

Supprimer le dossier temporaire à la fin des tests gb-anim ; faire logger l'erreur par le gestionnaire 500 de `app.ts`.

## Résolution

`assets-tools/test/animations-index.test.mjs` : les dossiers `gb-anim-*` et `gb-atlas-*` sont supprimés à la fin de chaque test (`t.after`) ; plus aucun dossier ajouté dans /tmp après le test. Le gestionnaire 500 de `app.ts` journalise maintenant la méthode et l'URL avec l'erreur. Côté outils de smoke, voir GB-151 (erreur réelle affichée). Les dossiers déjà présents dans /tmp (gb-anim-_, gb-lock-_, gb-zip-_, gb-gltf-_...) n'ont pas été purgés.
