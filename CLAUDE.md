# game-builder

Studio de création de jeux vidéo guidé par l'IA pour les jeunes créateurs (12 ans et plus). La spécification de référence est [docs/SPEC.md](docs/SPEC.md) : la lire avant tout travail.

Cadre machine (Android, émulateur, Flutter, Godot) : [../DEV-TOOLS.md](../DEV-TOOLS.md).

## Règles

- **Code, identifiants, commentaires et messages de commit en anglais.** Interface, textes destinés à l'enfant et prompts de l'IA en **français** par défaut, via i18n (FR/EN) : aucune chaîne d'interface codée en dur.
- **Dépôt public (MIT) : ne jamais commiter de secret.** Le jeton Claude se trouve uniquement dans `~/docker/game-builder/.env`. `data/` (projets, assets téléchargés, état) est ignoré par git.
- Assets : **CC0 uniquement**, téléchargés par script dans `data/assets/` et jamais commités.
- Garde-fou de quota : `config/quota.json` et `node tools/quota-guard.mjs check|wait`. Les agents de dev le consultent avant les tâches lourdes.
- Déploiement : `~/docker/game-builder`, port 8098, réseau local uniquement.

## Façon de travailler

- **Tâches complexes ou longues : lancer un workflow** (outil Workflow) d'agents Sonnet, avec un effort ajusté à la complexité de chaque sous-tâche (`low` pour le mécanique, `medium`/`high` pour la conception ou le débogage). Pour une sous-tâche extrêmement complexe, utiliser un agent Opus en effort `medium`. Cette instruction vaut accord explicite de l'utilisateur pour l'orchestration multi-agents ; consulter le garde-fou de quota avant.
- **Tâche finie = commitée et poussée** sur `origin`, sans demander à l'utilisateur. Rien ne doit rester seulement en local : tout est sauvegardé sur le dépôt (en respectant les règles ci-dessus : pas de secret, pas de `data/`).
- **Déploiement automatique** : dès que le travail est testé (`npm run test`, `typecheck`, `lint`, `format:check` verts), redéployer sans demander : `cd ~/docker/game-builder && docker compose up -d --build`, puis vérifier `/api/health`.
- **Problèmes hors sujet → backlog** : quand un agent repère un problème sans lien avec la tâche en cours (bug, dette, incohérence de spec), il ne le corrige pas au passage : il crée un nouveau ticket `backlog/GB-XXX-titre-court.md` (numéro suivant le plus haut existant, même format que les tickets existants : type, priorité, statut, constat, piste de correction) et ajoute sa ligne au tableau de `backlog/README.md`. Le ticket est commité avec le reste et sera traité dans une session suivante. Dans un workflow, les agents remontent ces constats à l'orchestrateur, qui crée les tickets pour éviter les collisions de numéros.
- **Phase de test** : toutes les données déployées (`~/docker/game-builder/data/`) sont des données de test et peuvent être supprimées ou réinitialisées librement si un changement l'exige (les assets CC0 se re-téléchargent par script). Ne jamais toucher à `.env` ni à `config/`.

## Commandes

- `npm install` : installe tous les workspaces (apps/web, apps/server, packages/shared, packages/quota).
- `npm run dev | build | test | typecheck | lint | format:check` depuis la racine (Vitest + `node --test` pour assets-tools, TypeScript 6, ESLint, Prettier). Tout doit rester vert avant un commit.
- `npm run dev` : serveur Fastify (tsx watch, port 8098) + Vite (port 5173, proxy vers le serveur).
- Serveur seul après build : `node apps/server/dist/main.js` depuis la racine. Variables : `PORT` (8098), `HOST`, `DATA_DIR` (défaut `data/`), `CLAUDE_CODE_OAUTH_TOKEN`, optionnelles `GB_AGENT_MODEL`, `GB_AGENT_MAX_TURNS`, `GB_TEMPLATES_DIR`, `GB_WEB_DIST`, `GB_ALLOWED_HOSTS` (noms d'hôte acceptés en plus de localhost et des IP), `GB_PACK_VISION` (`off` coupe le classement des packs par vision), `GB_PACK_VISION_MODEL`, `GB_PACK_VISION_INTERVAL_S` (20), `GB_PACK_VISION_DAILY_MAX` (150), `GB_PACK_COMPOSE` (`off` coupe l'assemblage des éléments composés par vision), `GB_PACK_COMPOSE_DAILY_MAX` (20), `LOG_LEVEL`. En dev sans jeton, `CLAUDE_CONFIG_DIR` peut pointer vers une config Claude Code connectée.
- Conteneur : `deploy/start.mjs` (CMD) lance le serveur puis télécharge et indexe en arrière-plan les packs du profil `GB_ASSETS_PROFILE` (`off` par défaut, `starter` ou `full` ; le déploiement met `full`), état dans `data/assets/_status.json`, classement des packs dans `data/assets/packs.json` (`GET /api/packs`). Variables optionnelles : `GB_ASSETS_CONCURRENCY` (2), `GB_ASSETS_LOCK=data` (hashes écrits dans `data/` plutôt que dans le dépôt, automatique si le dépôt est en lecture seule).
- **Tests navigateur (testeurs et agents)** : un jeu ouvert avec `?gbtest=1` (`/games/<id>/index.html?gbtest=1`, ou le studio / `/play/<id>` avec `?gbtest=1`) simule des touches maintenues et expose l'état du jeu, **uniquement si le serveur tourne avec `GB_TEST_HOOK=1`** (variable absente par défaut et dans le conteneur déployé : le fichier `/vendor/gb-test.js` y répond 404 et le paramètre ne fait rien). Sur la page du jeu ou du studio : `window.__gbtest.hold('right', 'jump')`, `.release()`, `await .state()` (position du héros, score, animations Phaser, erreurs...). Dans le studio l'iframe est cross-origin : le crochet du studio passe par postMessage, aucune frappe automatisée n'est nécessaire. Détails : [docs/CONTRACTS.md](docs/CONTRACTS.md) section J.
- **Test de fumée local** : `npm run smoke` (Playwright, Chromium sans affichage ; local seulement, pas de CI, pas dans `npm test`). Il démarre son propre serveur (dossier de données temporaire, crochet activé), génère un projet à thème, le joue touches maintenues et vérifie : pas d'erreur console, emplacements animés (`anim_enemy`, `anim_coin`), héros qui bouge, aussi via `/play/<id>` (faire `npm run build` avant pour que le studio ait le crochet). À lancer après toute modification des gabarits, des packs ou des thèmes. N'utilise jamais `~/docker/game-builder/data`.
- **Captures des mondes 3D** : `npm run smoke:3d-themes -- --out <dossier> [--themes city,forest] [--templates explore-3d,race-3d]` enregistre une capture par thème 3D et par gabarit (`explore-3d`, `race-3d`) avec la forme du monde et le décor réellement posés, pour les regarder (le décor est-il reconnaissable, rien ne flotte, l'échelle est crédible). Même cadre que le test de fumée (dossier de données temporaire, bibliothèque lue seulement).
- **Éléments composés (GB-100)** : objets de plusieurs tuiles (voitures de Roguelike Modern City) assemblés par l'indexeur (`_composed/`, `composites.json`), décrits à la main (`assets-tools/composites/`, prioritaire) ou par le job de vision `PackComposeJob`. `npm run compose-packs -w @game-builder/server -- [--only id] [--dry-run] [--review <dossier>] [--promote] [--reindex]` le lance une fois en avant-plan (`--dry-run` : grille et candidats, sans appel au modèle). `npm run smoke:composites -- --out <dossier> [--assets <bibliothèque>]` enregistre des captures d'un jeu avec une voiture composée (à regarder). Détails : [docs/CONTRACTS.md](docs/CONTRACTS.md) section I.8.
- `npm run assets:setup` (ou `assets:download`, `assets:download:full`, `assets:index`) : bibliothèques CC0 dans `data/assets/`.
- `npm run i18n:templates` : après toute modification de `templates/<id>/locales/*.json`, régénère `apps/web/src/locales/*/{params,templates}.json` (un test vérifie la synchro).
- Gabarits : `templates/<id>/` ; modules partagés `templates/_shared/gb-bridge.js` et `gb-touch.js` (servis en `/vendor/`).
- Contrats entre les parties (API REST/SSE, gabarits de jeux, assistant, i18n, quota) : [docs/CONTRACTS.md](docs/CONTRACTS.md).
- Docker : `cd ~/docker/game-builder && docker compose up -d --build` (image construite depuis ce dépôt, `deploy/Dockerfile`), santé sur `/api/health`.

## Tests navigateur

- Le Chrome de test doit utiliser **http://192.168.1.147:8098** : `http://localhost:8098` ne charge pas dans ce navigateur (autre hôte ou résolution vers `::1`), alors que `curl localhost:8098` répond. Le conteneur publie 192.168.1.147:8098 et 127.0.0.1:8098 (pas `::1`) ; le serveur écoute sur 0.0.0.0, ce qui suffit pour l'IP du réseau local.
- **Chrome connecté** : avant tout test navigateur, vérifier que l'extension est connectée (`list_connected_browsers` non vide ; sinon prévenir l'utilisateur avant de tester, ne pas se rabattre en silence sur Playwright). Le Chrome connecté peut être celui du PC Windows de l'utilisateur, sur le réseau local : il joint `http://192.168.1.147:<port>`, donc un serveur de test lancé avec `HOST=0.0.0.0` sur un port libre est joignable.
- **WebGL en test de fumée** : `npm run smoke` lance Chromium avec le rendu WebGL logiciel (`--use-angle=swiftshader --enable-unsafe-swiftshader`) et joue un jeu `explore-3d` et un `race-3d` (pas d'erreur console, héros ou véhicule qui bouge, canvas WebGL non vide).
