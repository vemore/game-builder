# GB-161 — /tmp encombré de dossiers gb-anim-* laissés par les tests

- **Type** : Dette · **Priorité** : Basse · **Statut** : prêt
- **Origine** : workflow 2026-12-09 (GB-142)

## Constat

Des centaines de dossiers `/tmp/gb-anim-*` subsistent (tests d'assets-tools), et le quota disque de /tmp atteint a fait échouer le smoke avec une erreur -122 (EDQUOT) en HTTP 500 sans message clair.

## Piste de correction

Supprimer le dossier temporaire à la fin des tests gb-anim ; faire logger l'erreur par le gestionnaire 500 de `app.ts`.
