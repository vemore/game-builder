# game-builder

Studio de création de jeux vidéo guidé par l'IA pour les jeunes créateurs (12 ans et plus). La spécification de référence est [docs/SPEC.md](docs/SPEC.md) : la lire avant tout travail.

Cadre machine (Android, émulateur, Flutter, Godot) : [../DEV-TOOLS.md](../DEV-TOOLS.md).

## Règles

- **Code, identifiants, commentaires et messages de commit en anglais.** Interface, textes destinés à l'enfant et prompts de l'IA en **français** par défaut, via i18n (FR/EN) : aucune chaîne d'interface codée en dur.
- **Dépôt public (MIT) : ne jamais commiter de secret.** Le jeton Claude se trouve uniquement dans `~/docker/game-builder/.env`. `data/` (projets, assets téléchargés, état) est ignoré par git.
- Assets : **CC0 uniquement**, téléchargés par script dans `data/assets/` et jamais commités.
- Garde-fou de quota : `config/quota.json` et `node tools/quota-guard.mjs check|wait`. Les agents de dev le consultent avant les tâches lourdes.
- Déploiement : `~/docker/game-builder`, port 8098, réseau local uniquement.

## Commandes

- `npm install` : installe tous les workspaces (apps/web, apps/server, packages/shared, packages/quota).
- `npm run dev | build | test | typecheck | lint | format:check` depuis la racine (Vitest + `node --test` pour assets-tools, TypeScript 6, ESLint, Prettier). Tout doit rester vert avant un commit.
- `npm run dev` : serveur Fastify (tsx watch, port 8098) + Vite (port 5173, proxy vers le serveur).
- Serveur seul après build : `node apps/server/dist/main.js` depuis la racine. Variables : `PORT` (8098), `HOST`, `DATA_DIR` (défaut `data/`), `CLAUDE_CODE_OAUTH_TOKEN`, optionnelles `GB_AGENT_MODEL`, `GB_AGENT_MAX_TURNS`, `GB_TEMPLATES_DIR`, `GB_WEB_DIST`, `GB_ALLOWED_HOSTS` (noms d'hôte acceptés en plus de localhost et des IP), `LOG_LEVEL`. En dev sans jeton, `CLAUDE_CONFIG_DIR` peut pointer vers une config Claude Code connectée.
- `npm run assets:setup` (ou `assets:download`, `assets:download:full`, `assets:index`) : bibliothèques CC0 dans `data/assets/`.
- `npm run i18n:templates` : après toute modification de `templates/<id>/locales/*.json`, régénère `apps/web/src/locales/*/{params,templates}.json` (un test vérifie la synchro).
- Gabarits : `templates/<id>/` ; modules partagés `templates/_shared/gb-bridge.js` et `gb-touch.js` (servis en `/vendor/`).
- Contrats entre les parties (API REST/SSE, gabarits de jeux, assistant, i18n, quota) : [docs/CONTRACTS.md](docs/CONTRACTS.md).
- Docker : `cd ~/docker/game-builder && docker compose up -d --build` (image construite depuis ce dépôt, `deploy/Dockerfile`), santé sur `/api/health`.
