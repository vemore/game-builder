# GB-099 — `GET /api/projects/:id/credits?locale=en` renvoie le nom français

- **Type** : Bug · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow 2026-12-08

## Constat

Le paramètre `locale` semble ignoré : le nom renvoyé est le même que sans paramètre. À vérifier si le paramètre s'appelle bien ainsi dans `apps/server/src/routes/api.ts`.

## Piste de correction

Relire la route credits et valider le paramètre avec le schéma de locale ; ajouter un test.

## Réalisation

- La route des crédits valide `?locale=` (`CreditsQuerySchema`) et le transmet à `store.credits`. Test `?locale=en` renvoie « Knight ».
- Reste à voir dans le vrai Chrome : rien de particulier.
