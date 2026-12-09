# GB-125 — Notices locales perdues quand la conversation est relue

- **Type** : UX · **Priorité** : Basse · **Statut** : prêt
- **Origine** : workflow 2026-12-09 (GB-116)

## Constat

x

## Piste de correction

Les notices locales (auto-fix, « restauré » quand non enregistré) ne sont pas stockées côté serveur. Le resync après un tour interrompu les remet après le message précédent (`mergeLocalNotices`) tant que la page est ouverte, mais elles disparaissent au rechargement de la page.
