# Déploiement (Docker, réseau local)

- `Dockerfile` : build multi-étapes (Node 24), image finale avec git, utilisateur non-root, healthcheck sur `/api/health`, port 8098.
- `docker-compose.yml` : service `game-builder`, port 8098 publié sur `GB_BIND_ADDR` (loopback par défaut), rootfs en lecture seule, `cap_drop: ALL`, `no-new-privileges`, limites mémoire/processus, données dans `./data`, `config/quota.json` monté en lecture seule.
- `start.mjs` : point d'entrée du conteneur. Il démarre le serveur tout de suite et télécharge puis indexe en arrière-plan les packs d'assets CC0 du profil `GB_ASSETS_PROFILE` (`off`, `starter` ou `full` ; le compose du dépôt et le déploiement réel mettent `full`). L'état est dans `data/assets/_status.json` (visible dans `GET /api/packs`). Une fois les packs installés, un redémarrage ne retélécharge rien. `GB_ASSETS_CONCURRENCY` (2) règle le nombre de téléchargements parallèles. L'amorçage prend le verrou `data/assets/_index.lock` (partagé avec l'indexeur lancé par le serveur après un passage d'éléments composés) : il attend qu'une réindexation en cours finisse.
- `.env.example` : modèle du fichier `.env` (jeton `CLAUDE_CODE_OAUTH_TOKEN`).

Le déploiement réel se trouve dans `~/docker/game-builder/` (hors dépôt) ; son `docker-compose.yml` construit l'image depuis `~/workspace/game-builder`.

## Mise en route

1. `cp .env.example .env && chmod 600 .env`, puis renseigner `CLAUDE_CODE_OAUTH_TOKEN` (obtenu avec `claude setup-token`).
2. Copier `config/quota.json` du dépôt dans `config/quota.json` à côté du compose.
3. `docker compose up -d --build`
4. Pour l'ouvrir depuis le réseau local, mettre `GB_BIND_ADDR=<ip-lan-du-serveur>` dans le `.env` (le port n'est jamais publié sur 0.0.0.0, l'application n'a pas d'authentification) ; si les clients utilisent un nom d'hôte, le lister dans `GB_ALLOWED_HOSTS` (liste séparée par des virgules ; localhost et les adresses IP sont toujours acceptés).
5. Ouvrir http://<ip-du-serveur>:8098

Arrêt : `docker compose down`. Mise à jour : `git pull` dans le dépôt, puis `docker compose up -d --build`.
Les données (projets, assets, état) vivent dans `./data` et survivent aux mises à jour.

## Packs d'assets (profil complet)

Au premier démarrage avec `GB_ASSETS_PROFILE=full`, le conteneur télécharge environ 600 Mo de packs CC0 depuis OpenGameArt (reprise possible, packs déjà présents ignorés) puis régénère `manifest.json`, `heroes.json` et `packs.json`. Le serveur répond pendant ce temps (les packs apparaissent au fur et à mesure de l'indexation finale) ; la progression se lit dans `data/assets/_status.json` ou dans `docker compose logs`. Compter environ 700 Mo de disque en plus dans `./data`. Les hashes des archives sont vérifiés contre `assets-tools/checksums.lock.json` ; les nouveaux vont dans `data/assets/_downloads/checksums.local.json` (le dépôt est en lecture seule dans le conteneur). Pour ne rien télécharger : `GB_ASSETS_PROFILE=off`.
