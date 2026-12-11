# GB-150 — Smoke : scénario arcade-canvas en échec (hero_wrong_view, kenney-pixel-shmup/0004)

- **Type** : Bug · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow 2026-12-09 (GB-134)

## Constat

Pendant `npm run smoke` (bibliothèque ~/docker/game-builder/data/assets, thèmes recalculés), le scénario playArcadeKeyedHero échoue : PUT /api/projects/<id>/slots/hero répond 400 `hero_wrong_view` (« hero kenney-pixel-shmup/0004 does not fit the game view »). Sans lien avec le lot GB-129/131/132/134. Non vérifié sur l'ancienne base : peut être un décalage entre heroes.json / packs.json de la bibliothèque de test et le code.

## Piste de correction

Relancer le smoke sur main avec une bibliothèque réindexée (`node assets-tools/src/index.mjs` sur une copie) pour savoir si c'est une régression de code ou un index périmé ; sinon corriger la vue attendue du héros du scénario arcade ou le classement du pack kenney-pixel-shmup.

## Résolution

Pas de régression de code : `kenney-pixel-shmup/0004` est bien classé `views: ["topdown"]` dans le `heroes.json` déployé (indexé le 2026-12-09), et le scénario du test de fumée (corrigé par le commit 9db021e, jeu arcade vue de dessus, thème `space`) passe : « the rotate-up ship is drawn on the paddle without a quarter turn ». L'échec venait d'un scénario qui jouait le vaisseau dans une vue de côté. Aucune réindexation n'a été nécessaire. Vérifié par un `npm run smoke` complet sur la bibliothèque déployée.
