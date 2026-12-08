# GB-099 — `GET /api/projects/:id/credits?locale=en` renvoie le nom français

- **Type** : Bug · **Priorité** : Basse · **Statut** : prêt
- **Origine** : workflow 2026-12-08

## Constat

Le paramètre `locale` semble ignoré : le nom renvoyé est le même que sans paramètre. À vérifier si le paramètre s'appelle bien ainsi dans `apps/server/src/routes/api.ts`.

## Piste de correction

Relire la route credits et valider le paramètre avec le schéma de locale ; ajouter un test.
