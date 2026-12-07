# Game Builder

**Un studio de création de jeux vidéo guidé par l'IA, pour les jeunes créateurs (12 ans et plus).**

_English version below._

L'écran est partagé en deux, un peu comme Bolt ou Lovable mais pour des jeux : à gauche, un **compagnon de création** qui guide l'enfant pas à pas ; à droite, **son jeu, jouable en direct**. Pas de page blanche ni de jargon : chaque idée (gravité, vitesse, règles, ambiance) est expliquée en une phrase simple, et chaque changement se voit tout de suite.

> Captures d'écran : à venir.

## Fonctionnalités

- **Assistant de création** en cartes illustrées : 2D ou 3D, genre (plateforme, aventure vue de dessus, arcade, exploration ou course 3D, ou « autre idée »), style visuel, héros (bibliothèque ou dessin envoyé), règles du jeu.
- **Génération immédiate** à partir de 4 gabarits jouables : plateforme 2D et aventure vue de dessus (Phaser 4), exploration 3D (Three.js), casse-briques (Canvas).
- **Curseurs** : chaque paramètre du jeu (vitesse, hauteur de saut, couleurs…) se règle en direct, sans IA, avec une explication en un clic.
- **Chat avec le compagnon** (texte ou voix) : l'IA (Claude Code, via le Claude Agent SDK) modifie le code du jeu et explique simplement ce qu'elle a fait.
- **Frise des étapes** : chaque changement est une étape ; on revient à n'importe laquelle sans rien perdre.
- **Plusieurs projets**, chacun dans son propre dossier, et un **mode joueur** plein écran pour jouer depuis une tablette ou un téléphone du réseau local.
- **Garde-fou de quota** : l'IA se met en pause avant d'épuiser l'abonnement et reprend toute seule ; les curseurs et le jeu restent utilisables.
- **Interface en français**, avec bascule en anglais.

## Installation (développement)

Prérequis : Node.js 22.12 ou plus récent, git.

```bash
npm install
npm run assets:setup   # télécharge les bibliothèques CC0 (~160 Mo) et construit l'index
npm run dev            # serveur (port 8098) + interface Vite (port 5173)
```

Puis ouvrir http://localhost:5173. Pour l'IA en développement, soit définir `CLAUDE_CODE_OAUTH_TOKEN`, soit pointer `CLAUDE_CONFIG_DIR` vers un dossier de configuration Claude Code déjà connecté.

Autres commandes : `npm run build`, `npm test`, `npm run typecheck`, `npm run lint`, `npm run format`.

## Jeton Claude

Le studio utilise un **abonnement Claude** (pas de clé API facturée à l'usage).

1. Sur une machine où Claude Code est installé et connecté : `claude setup-token`, puis suivre la procédure dans le navigateur.
2. Coller le jeton affiché dans `~/docker/game-builder/.env` :
   ```
   CLAUDE_CODE_OAUTH_TOKEN=...
   ```
3. `chmod 600 ~/docker/game-builder/.env`. Ce fichier est **hors du dépôt** et ne doit jamais être commité.

Sans jeton, tout fonctionne sauf le chat : le compagnon affiche un message clair (« il manque sa clé d'accès »), et `GET /api/health` répond `agentReady: false`.

## Quota

`config/quota.json` (sans secret) fixe les limites :

```json
{
  "fiveHourMaxPercent": 50,
  "weeklyReservePercentPerRemainingDay": 10,
  "pollIntervalSeconds": 300,
  "failOpenWhenUnknown": true
}
```

- Pause quand la fenêtre de 5 h atteint `fiveHourMaxPercent` %.
- Pause quand la semaine atteint `100 − 10 × jours restants` % (à 3 jours de la réinitialisation : 70 %).
- Reprise automatique dès que la mesure repasse sous les seuils, ou à la réinitialisation.

En production, le fichier est monté depuis `~/docker/game-builder/config/quota.json`. Pour le développement avec des agents : `node tools/quota-guard.mjs check|wait [--max-seconds N]` (code 0 = continuer, 75 = pause).

## Assets

Seules des bibliothèques **CC0** sont utilisées (Kenney, Quaternius, boucles musicales OpenGameArt marquées CC0). Elles sont téléchargées dans `data/assets/` et **jamais commitées** :

```bash
npm run assets:download        # profil "starter" (~160 Mo)
npm run assets:download:full   # profil complet (~600 Mo)
npm run assets:index           # manifest.json, CREDITS.md, miniatures
```

Détails et sources : [assets-tools/README.md](assets-tools/README.md). CC0 n'exige aucune attribution ; `data/assets/CREDITS.md` liste tout de même les auteurs. Les jeux n'utilisent aucun CDN : Phaser et Three.js sont servis localement.

## Déploiement (Docker, réseau local)

Le déploiement se trouve dans `~/docker/game-builder/` (compose, `.env`, `config/quota.json`, volume `data/`). L'image est construite depuis ce dépôt.

```bash
cd ~/docker/game-builder
docker compose up -d --build     # http://<ip-du-serveur>:8098
docker compose logs -f
```

Pour les assets dans le conteneur : copier un `data/assets/` existant dans `~/docker/game-builder/data/assets/`, ou lancer `docker compose exec game-builder npm run assets:setup` (sans miniatures, `sharp` n'étant pas installé dans l'image). Détails : [deploy/README.md](deploy/README.md).

Le studio n'a ni comptes ni authentification : il ne doit être exposé que sur le réseau local.

## Documentation

- [docs/SPEC.md](docs/SPEC.md) : spécification produit.
- [docs/CONTRACTS.md](docs/CONTRACTS.md) : contrats techniques (API REST/SSE, gabarits, i18n, quota).

## Licence

Code sous licence [MIT](LICENSE). Assets téléchargés : CC0 1.0 (domaine public).

---

## English

**An AI-guided video game creation studio for young creators (12+).**

The screen is split in two, like Bolt or Lovable but for games: a **creation companion** on the left guides the child step by step, and **their game, playable live**, is on the right. The UI is French by default with an English switch.

### Features

- Illustrated wizard: 2D or 3D, genre, visual style, hero (library asset or uploaded drawing), game rules.
- Instant generation from 4 playable templates: 2D platformer and top-down adventure (Phaser 4), 3D exploration (Three.js), brick breaker (Canvas).
- Live sliders for every game parameter (no AI involved), each with a one-sentence explanation.
- Chat (text or voice) with the companion: Claude Code (through the Claude Agent SDK) edits the game code, limited to the project's `game/` folder with file tools only.
- Step timeline backed by one git repository per project; restoring a step never loses anything.
- Several projects, full-screen player mode for other devices on the LAN.
- Quota guard: AI work pauses before the subscription limits are used up and resumes automatically.

### Getting started

```bash
npm install
npm run assets:setup   # download CC0 libraries (~160 MB) and build the index
npm run dev            # server on 8098 + Vite on 5173
```

**Claude token**: run `claude setup-token` on a logged-in machine and put `CLAUDE_CODE_OAUTH_TOKEN=...` in `~/docker/game-builder/.env` (outside the repository, `chmod 600`, never committed). Without it, everything but the chat works.

**Quota**: `config/quota.json` (`fiveHourMaxPercent`, `weeklyReservePercentPerRemainingDay`, `pollIntervalSeconds`, `failOpenWhenUnknown`).

**Deploy**: `cd ~/docker/game-builder && docker compose up -d --build`, then open `http://<server-ip>:8098`. LAN only: there is no authentication, so the port is published on loopback unless `GB_BIND_ADDR` is set to the LAN address. The server also rejects requests whose `Host` is neither localhost, an IP address nor listed in `GB_ALLOWED_HOSTS`, and cross-site state-changing requests.

**Assets**: CC0 only (Kenney, Quaternius, OpenGameArt CC0 music), downloaded into `data/assets/`, never committed. See [assets-tools/README.md](assets-tools/README.md).

**Docs**: [docs/SPEC.md](docs/SPEC.md) (product, French), [docs/CONTRACTS.md](docs/CONTRACTS.md) (interfaces, English).

### License

Code: [MIT](LICENSE). Downloaded assets: CC0 1.0.
