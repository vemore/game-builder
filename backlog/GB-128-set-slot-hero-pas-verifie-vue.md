# GB-128 — `PUT /slots/hero` accepte un héros d'une autre vue que celle du jeu

- **Type** : Bug · **Priorité** : Basse · **Statut** : prêt
- **Origine** : workflow 2026-12-09 (GB-110)

## Constat

`ProjectStore.setSlot` (`apps/server/src/store/project-store.ts`, vers la ligne 655) ne vérifie pas `heroFitsProject` : un héros de côté peut être posé dans un jeu en vue du dessus par `PUT /api/projects/:id/slots/hero`. L'assistant et la liste `GET /api/heroes?view=` filtrent bien, mais pas cette route.

## Piste de correction

Valider les vues du héros contre `viewsFor(project)` dans `setSlot` et répondre 400 (clé d'erreur dédiée, FR/EN) ; ajouter un test dans `apps/server/test/`.
