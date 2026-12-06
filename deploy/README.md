# Déploiement (Docker, réseau local)

- `Dockerfile` : build multi-étapes (Node 24), image finale avec git, utilisateur non-root, healthcheck sur `/api/health`, port 8098.
- `docker-compose.yml` : service `game-builder`, port `8098:8098`, données dans `./data`, `config/quota.json` monté en lecture seule.
- `.env.example` : modèle du fichier `.env` (jeton `CLAUDE_CODE_OAUTH_TOKEN`).

Le déploiement réel se trouve dans `~/docker/game-builder/` (hors dépôt) ; son `docker-compose.yml` construit l'image depuis `~/workspace/game-builder`.

## Mise en route

1. `cp .env.example .env && chmod 600 .env`, puis renseigner `CLAUDE_CODE_OAUTH_TOKEN` (obtenu avec `claude setup-token`).
2. Copier `config/quota.json` du dépôt dans `config/quota.json` à côté du compose.
3. `docker compose up -d --build`
4. Ouvrir http://<ip-du-serveur>:8098

Arrêt : `docker compose down`. Mise à jour : `git pull` dans le dépôt, puis `docker compose up -d --build`.
Les données (projets, assets, état) vivent dans `./data` et survivent aux mises à jour.
