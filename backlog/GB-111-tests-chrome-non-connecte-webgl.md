# GB-111 — Tests navigateur : extension Chrome non connectée et pas de WebGL en headless

- **Type** : Outillage · **Priorité** : Moyenne · **Statut** : prêt
- **Origine** : workflow 2026-12-08

## Constat

Pendant le workflow, `tabs_context_mcp` répond « Browser extension is not connected » et `list_connected_browsers` renvoie `[]` : tous les tests ont dû passer par Playwright headless, sans WebGL (les jeux 3D, ciel et brouillard, ne se vérifient pas) ni police emoji.

## Piste de correction

Décision du 2026-12-09 : les deux.

1. Skill `lancer-session` (et procédure de workflow) : vérifier que Chrome et l'extension sont connectés (`list_connected_browsers` non vide) au lancement ; sinon, relancer Chrome avec l'extension ou prévenir l'utilisateur avant les tests.
2. Test de fumée : lancer Chromium avec un rendu WebGL logiciel (SwiftShader, `--use-angle=swiftshader --enable-unsafe-swiftshader`) et ajouter un passage sur un jeu 3D (pas d'erreur console, héros qui bouge, canvas non vide).
