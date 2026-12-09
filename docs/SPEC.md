# game-builder — Spécification (v1 / MVP)

> Studio de création de jeux vidéo guidé par l'IA, pour les jeunes créateurs (12 ans et plus, accompagnés de leurs parents).
> Code, identifiants et commentaires en **anglais**. Interface, textes et prompts envoyés à l'IA en **français** par défaut, avec une bascule **FR/EN** (i18n).

## 1. Vision

L'écran est partagé en deux, comme sur Bolt ou Lovable mais pour des jeux :

- **À gauche, le compagnon de création.** Il guide l'enfant étape par étape, propose des cartes de choix illustrées, offre un chat libre (texte ou saisie vocale) et des curseurs de paramètres.
- **À droite, le jeu jouable en direct.** Il est rendu dans une iframe isolée et se recharge à chaque modification.

L'enfant n'est jamais face à une page blanche ni à du jargon : chaque notion (gravité, vitesse, règles, ambiance) est expliquée en une phrase simple, avec un exemple concret.

## 2. Décisions validées

| Sujet              | Décision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Moteur IA          | **Claude Code par abonnement**, en headless via le **Claude Agent SDK (TypeScript)** dans le conteneur. Authentification par **jeton longue durée** (`claude setup-token`) dans `CLAUDE_CODE_OAUTH_TOKEN`, stocké dans `~/docker/game-builder/.env`, **jamais commité**.                                                                                                                                                                                                                                                                                                                          |
| Génération         | **Hybride.** Des gabarits de genre paramétrables, que les curseurs modifient sans appel IA, et l'IA qui écrit du code seulement pour les nouveautés demandées.                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Utilisateurs       | **Un seul utilisateur**, sans profils ni authentification (accès limité au réseau local).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Historique         | **Un dépôt git interne par projet**, avec un commit à chaque étape et une frise visuelle (« Étape 3 : j'ai ajouté des ennemis ») qui permet de revenir à n'importe quel point. Le jargon git reste invisible.                                                                                                                                                                                                                                                                                                                                                                                     |
| Assets             | Bibliothèques **CC0 uniquement**, partagées entre projets : Kenney (2D, 3D, sons, interface), Quaternius et Poly Pizza (3D low-poly), OpenGameArt (filtré CC0), sons Freesound CC0. Un index (manifest) permet la recherche par tags. Les objets qui couvrent plusieurs tuiles d'une planche (les voitures de Roguelike Modern City) sont assemblés en une seule image (éléments composés, GB-100) ; des recettes décrivent aussi des personnages faits de parties séparées (Shape Characters, Monster Builder, couleurs assorties, GB-136) et des bâtiments faits de tuiles (Tiny Town, GB-137). |
| Images de l'enfant | **Upload autorisé** (dessins, photos utilisés comme sprites), stockés dans le dossier du projet.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Modération         | Aucune consigne de contenu supplémentaire : l'outil est utilisé avec les parents.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Partage            | Un **mode joueur plein écran** (URL sans l'éditeur), jouable depuis un autre appareil du réseau local.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Dialogue           | Cartes de choix illustrées, chat libre, curseurs de paramètres et saisie vocale (Web Speech API, `fr-FR`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Stack              | Monorepo **TypeScript** (npm workspaces) : `apps/web` (React, Vite, i18next), `apps/server` (Node, Fastify, SSE, Agent SDK), `packages/shared` (types, schéma des projets), `packages/quota` (garde-fou de quota).                                                                                                                                                                                                                                                                                                                                                                                |
| Moteurs de jeu     | **Phaser 4** pour la 2D, **Three.js** pour la 3D et HTML5 Canvas brut pour les jeux minimalistes. L'IA ou le gabarit choisit selon le thème. Les bibliothèques sont servies localement (pas de CDN).                                                                                                                                                                                                                                                                                                                                                                                              |
| Déploiement        | Conteneur Docker, dossier `~/docker/game-builder`, port **8098**, réseau local uniquement. Les volumes de données (projets, assets) sont séparés du code.                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Dépôt              | GitHub **vemore/game-builder**, public, **licence MIT**. Aucun secret commité (`.env`, jetons, données de projets).                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |

## 3. Parcours guidé (assistant de création)

1. **Nouveau projet** : nom et emoji ou icône.
2. **Vue** (GB-110) : « 2D de côté », « 2D vue du dessus » ou « 3D », sur des cartes « illustration d'abord » (GB-001) : une grande animation en haut de la carte (boucle de 3 à 5 s enregistrée depuis les vrais gabarits), le titre et une phrase lisible (« On regarde le monde d'en haut, comme une carte : on se déplace dans toutes les directions, comme dans Zelda »). La dimension du projet (2D ou 3D) se déduit de la vue. Pendant tout l'assistant, le panneau de droite affiche l'aperçu de la carte survolée ou du dernier choix.
3. **Genre**, selon la vue : de côté, plateforme ou course de côté ; vue du dessus, aventure, labyrinthe ou tir vue du dessus (GB-127) ; 3D, course ou exploration ; l'arcade (casse-briques, esquive) est proposée dans les deux vues 2D ; « autre idée » (texte libre traité par l'IA) l'est dans toutes. Le style, le thème et le héros sont ensuite filtrés par la vue : un thème sans images pour la vue du jeu est refusé.
   - Avec « autre idée » (GB-003), l'IA pose ensuite 2 ou 3 questions ciblées sur l'idée (boutons ou réponse libre), puis propose à l'étape « Règles » des règles sur mesure, cochables, à la place des règles génériques. « Créer mon jeu » copie un **socle neutre** (`templates/_base` : structure, pont postMessage, contrôles tactiles, `game.config.json`, emplacements d'assets) et lance aussitôt une génération par l'IA, avec la progression de GB-004 : l'IA construit tout le jeu, choisit la technologie (Canvas, Phaser ou Three.js) et l'explique ; le héros (personnage du joueur) et le style sont imposés dans le prompt. Jamais de gabarit de genre par défaut : si le compagnon se repose (quota), l'assistant le dit gentiment et réessaie tout seul à son retour.
4. **Style visuel** : pixel art, cartoon, low-poly, dessin à la main… Chaque carte montre la même scène rendue dans chaque style, pour comparer.
5. **Héros et monde** (GB-002) : quatre voies, expliquées à l'enfant sur les cartes de l'étape : **bibliothèque** (index de personnages jouables, filtrés selon le genre et la dimension du projet, noms lisibles FR/EN, grandes vignettes animées au survol, au moins 12 héros par gabarit), **recherche en ligne** d'une image libre CC0 (le serveur cherche sur OpenGameArt, revérifie la licence, télécharge dans la limite d'un quota quotidien et note la source dans les crédits du jeu ; l'IA n'a jamais accès au réseau), **le compagnon le dessine** en code (formes, couleurs, animation simple) et **mon dessin** (upload). Le héros choisi est confirmé (image, nom, bouton pour changer), figure dans le récapitulatif et devient le personnage du joueur dans les quatre gabarits. Hors ligne, les voies en ligne échouent proprement et la bibliothèque continue de fonctionner.
6. **Règles et gameplay** : objectif, ennemis, score, vies. Chaque idée s'accompagne d'une explication simple de ce qu'elle implique.
7. **Génération immédiate**, puis la boucle libre : tester → ajuster (curseurs ou chat) → revenir en arrière. Le thème se change aussi après la génération (GB-098) : dans Régler → L'ambiance (cartes de thèmes de la vue du jeu, le jeu se repeint et se recharge, l'étape est annulable), ou en le demandant au compagnon (outils `list_themes` et `set_theme`). Pour un jeu écrit par l'IA (« autre idée »), le choix passe par le compagnon, qui réhabille lui-même ses fichiers ; le panneau est masqué pour l'arcade, dont le thème n'a pas d'effet visible.

Chaque étape validée produit un commit dans le git du projet. La frise des étapes reste visible, et un clic sur une étape restaure cet état (avec confirmation, sans perte : la restauration crée un nouveau commit).

## 4. Gabarits du MVP

Chaque gabarit est un mini-jeu complet, jouable et lisible, qui comprend :

- `game.config.json`, les paramètres exposés : nom, type, min/max, libellé i18n, explication pour l'enfant ;
- un code source structuré, que l'IA peut étendre (fichiers séparés, commentaires en anglais) ;
- des contrôles clavier et tactiles.

Les gabarits retenus :

1. **Plateforme 2D** (Phaser) : gravité, vitesse, hauteur de saut, ennemis, pièces, drapeau d'arrivée.
2. **Aventure vue de dessus 2D** (Phaser) : déplacement 8 directions, objets à collecter, PNJ, portes. La forme de la carte suit le thème (GB-145) : prairie avec arbres et mares (thèmes naturels), rues et immeubles (ville), dunes et oasis (désert), plaine étoilée avec astéroïdes et stations (espace), îles reliées par des pontons (pirates, océan), salles et couloirs (donjon, château), terrain dégagé (bonbons, cuisine...) ; les obstacles montrent en partie les images de décor des packs du thème.
3. **Course ou exploration 3D** (Three.js), deux gabarits (GB-117, GB-118) : **exploration** (`explore-3d`) : un personnage dans un monde dont la forme suit le thème (île, rues, plaine, enceinte), décoré de vrais modèles glTF du thème, collectibles, chronomètre ; **course** (`race-3d`) : une voiture sur un vrai circuit fermé généré (forme, longueur, largeur, graine), tours, points de passage, compte à rebours, chrono et meilleur temps, sortie de piste ralentie, décor du thème le long de la piste. À l'étape 6 (règles), les règles proposées dépendent du gabarit (la course n'a pas de pièces ni de vies : tours et chrono).
4. **Arcade minimal** (Canvas) : type casse-briques ou esquive, pour des idées simples.
5. **Genres de chaque vue 2D** (Phaser, GB-127), un gabarit par genre :
   - **Course de côté** (`race-2d`, vue de côté) : un bolide sur une piste générée (longueur, collines, tremplins, obstacles à sauter, turbos, graine), compte à rebours, adversaires qui sautent aussi les obstacles (gagner = arriver premier), pièces au sol et en l'air après les tremplins, chrono de course ; décor du thème le long de la piste. Pas de règle « arriver au bout » : l'arrivée est la course elle-même.
   - **Labyrinthe** (`maze-2d`, vue du dessus) : un labyrinthe généré (taille, largeur des couloirs, boucles, graine), sortie au point le plus éloigné, gemmes de préférence dans les culs-de-sac, monstres qui suivent les couloirs et pourchassent le héros quand il est proche, mode sombre (seul un halo autour du héros éclaire). Les murs suivent la forme de carte du thème (haies en prairie, toits en ville, murs de station dans l'espace, eau pour les îles, murs ailleurs).
   - **Tir vue du dessus** (`shooter-2d`, vue du dessus) : les cartes de l'aventure (même générateur, même forme par thème), des vagues de monstres de plus en plus nombreuses qui viennent par le chemin le plus court, un tir avec visée automatique (cadence, vitesse des projectiles, points de vie des monstres) ; sans la règle « ennemis », les monstres sont des cibles immobiles ; avec « arriver au bout », le portail n'apparaît qu'après la dernière vague.

Les curseurs modifient `game.config.json`. Le jeu relit sa configuration à chaud (`postMessage` depuis le studio), donc sans appel IA.

## 5. Architecture

```
apps/web        React SPA : studio (2 panneaux), liste des projets, mode joueur, page état/quota
apps/server     Fastify : API REST + SSE ; ProjectStore (FS + git) ; AgentRunner (Agent SDK) ; serveur statique des jeux et assets
packages/shared types partagés, schémas zod (Project, Step, GameConfig, AssetManifest)
packages/quota  lecture de l'utilisation, politique (config/quota.json), décision continuer/pause, CLI
templates/      gabarits de jeux
assets-tools/   scripts de téléchargement et d'indexation des bibliothèques CC0 (les assets eux-mêmes ne sont pas commités)
deploy/         Dockerfile, docker-compose.yml, .env.example (copiés ou référencés dans ~/docker/game-builder)
```

**Stockage (volume `data/`)** :

```
data/projects/<project-id>/   dépôt git ; project.json (métadonnées) ; game/ (index.html, src/, game.config.json, uploads/)
data/assets/<library>/...     bibliothèques partagées (lecture seule pour l'IA)
data/assets/manifest.json     index recherchable (id, chemin, type, tags, licence, source)
data/assets/<pack>/_composed/ images assemblées (éléments composés, recettes comprises) ; composites.json les décrit
data/state/                   état du quota, journal des sessions IA
```

**Agent IA (AgentRunner)** :

- Le prompt système est en français. Il décrit le gabarit, les conventions du projet et la consigne d'expliquer simplement ce qui a été fait.
- Le répertoire de travail est **limité à `data/projects/<id>/game/`**. Les assets sont accessibles en lecture seule.
- Outils autorisés : Read, Write, Edit, Glob, Grep, et un outil d'assets personnalisé qui recherche dans le manifest. **Pas de Bash ni d'accès réseau** (le jeu doit rester sain et sous contrôle).
- Le streaming de la réponse vers le panneau gauche passe par SSE. À la fin, le serveur valide le jeu (le fichier se charge sans erreur, via un contrôle headless si c'est possible) puis fait un commit avec un message lisible par l'enfant.
- Le tour du compagnon continue si la page est fermée, mise en veille ou rechargée ; au retour, le studio se rattache au tour en cours ou relit son résultat et recharge le jeu si une étape a été enregistrée. Seuls « Arrêter », la suppression du projet et l'arrêt du serveur interrompent un tour (GB-116), plus un abandon : un tour qui attend le quota **sans personne devant l'écran** pendant plus de 6 h (au-delà d'une session de 5 h, donc une pause ordinaire se règle toute seule) est abandonné, le compagnon le dit au retour de l'enfant (« Ton jeu n'a pas changé, redemande-moi ») au lieu d'exécuter des heures plus tard une demande périmée (GB-126). Un tour de ce genre ne retient pas les tâches de fond (classement des packs, poses de feuilles) (GB-124). Les petits messages du compagnon (correction automatique, étape restaurée) sont enregistrés avec la conversation et restent après un rechargement (GB-125).
- Une session de conversation par projet est conservée (reprise de contexte).
- La conversation (messages de l'enfant et du compagnon) est aussi **enregistrée par projet** (`data/state/conversations/<id>.json`) et réaffichée à la réouverture, dans les deux modes (voir section 10).

## 6. Garde-fou de quota (application et workflow de dev)

Configuration statique : `config/quota.json` (commité, sans secret).

```json
{
  "fiveHourMaxPercent": 50,
  "weeklyReservePercentPerRemainingDay": 10,
  "pollIntervalSeconds": 300,
  "failOpenWhenUnknown": true
}
```

Règles :

- **Session 5 h** : pause si l'utilisation est ≥ `fiveHourMaxPercent`.
- **Semaine** : pause si l'utilisation est ≥ `100 − weeklyReservePercentPerRemainingDay × joursRestantsAvantRéinitialisation` (jours restants en fractions de jour). Exemple : à 3 jours de la réinitialisation, on s'arrête à 70 %.
- La reprise est **automatique** : au plus tard à la réinitialisation concernée, ou dès qu'une nouvelle mesure repasse sous les seuils.

Sources de mesure, par ordre de priorité, à implémenter derrière une interface `UsageProvider` :

1. Les événements de limite d'usage émis par l'Agent SDK pendant les requêtes (`rate_limit` : utilisation et heure de réinitialisation), mis en cache dans `data/state/`.
2. L'endpoint d'utilisation de l'abonnement (`GET https://api.anthropic.com/api/oauth/usage`, en-tête `anthropic-beta: oauth-2025-04-20`), avec le jeton OAuth fourni par variable d'environnement. Il faut vérifier que le jeton `setup-token` y a accès ; sinon, la source est désactivée proprement.
3. Une erreur de limite atteinte (429 ou message « usage limit ») : l'heure de réinitialisation est extraite et la pause dure jusqu'à cette heure.
   Si aucune source n'est disponible : `failOpenWhenUnknown` (avertissement dans les journaux).

Dans l'application, une pause affiche un message bienveillant à l'enfant (« Le compagnon se repose, il revient vers 16 h 30. Tu peux continuer à jouer et à régler les curseurs ! »). Les fonctions sans IA (curseurs, jeu, historique) restent disponibles, et les demandes en attente repartent automatiquement.

**CLI** pour le workflow de dev : `node tools/quota-guard.mjs check|wait [--max-seconds N]`. Codes de sortie : `0` pour continuer, `75` pour une pause encore en cours.

## 7. Internationalisation

- i18next, avec des fichiers `apps/web/src/locales/{fr,en}/*.json`. Le français est la langue par défaut. Un sélecteur de langue se trouve dans l'en-tête.
- Les prompts de l'IA sont stockés par langue (`apps/server/src/prompts/{fr,en}/`). L'IA répond dans la langue de l'interface.
- Les libellés et explications des paramètres des gabarits sont des clés i18n.

## 8. Qualité, sécurité et dépôt

- Tests : Vitest (shared, quota, server : ProjectStore et politique de quota) et un test de fumée Playwright (création de projet, curseur, retour arrière), si le temps le permet.
- Les jeux tournent dans une `iframe sandbox="allow-scripts"`, servie depuis un chemin dédié.
- `.gitignore` strict : `.env*` (sauf `.env.example`), `data/`, `node_modules`, `dist`, les assets téléchargés et les jetons. Un hook ou script de recherche de secrets est lancé avant chaque commit (par exemple gitleaks si disponible, sinon un grep de motifs).
- README (FR et EN) : présentation, installation, configuration du jeton, configuration du quota, déploiement, licences des assets.

## 9. Dimension didactique (GB-006)

L'application explique les concepts du jeu vidéo et de la programmation. Contrats détaillés dans [CONTRACTS.md](CONTRACTS.md), section F.

- **Glossaire** : 26 mots (asset, sprite, bibliothèque, moteur de jeu, rendu, HTML, JavaScript, Canvas, Phaser, Three.js, 2D, 3D, pixel art, low-poly, gravité, collision, boucle de jeu, variable, paramètre, fichier de configuration, IA, prompt, historique, bug, difficulté, récompense), relus et versionnés dans `locales/{fr,en}/glossary.json`. Partout (assistant, curseurs, chat, historique, fiches), un mot du glossaire est souligné ; un clic ouvre une info-bulle (définition simple, exemple tiré du jeu, « En savoir plus »).
- **Suivi léger** : pages « Mes mots » et « Ce que j'ai appris », neuf badges (premier jeu, premier jeu 3D, 10 mots, première modification de code…), stockés dans le navigateur, sans note ni comparaison.
- **« Comment est fait ton jeu »** : fiche par projet (onglet « Comprendre ») : technologie et raison du choix, schéma page web → JavaScript → bibliothèque → écran.
- **L'IA professeur** : à chaque changement, un paragraphe 💡 explique un concept, les mots du glossaire sont employés tels quels, et l'IA propose d'approfondir.
- **Le code expliqué** : le code modifié par la dernière étape de l'IA, avec une explication par ligne (notes de l'IA, sinon règles simples) ; l'enfant peut changer un nombre, une couleur ou un vrai/faux. Le changement est une étape de l'historique (type `code`) et s'annule comme n'importe quelle étape.
- **« Le sais-tu ? »** : faits contextuels selon l'activité du compagnon (lecture, écriture, réflexion, vérification) et selon l'étape de l'assistant, avec une petite API réutilisable (GB-004).

**Progression de la génération (GB-004)** : pendant un tour d'IA, le panneau de gauche affiche une barre par phases (Comprendre, Imaginer, Écrire, Vérifier, Enregistrer, sans faux pourcentage), le temps écoulé, la dernière action en langage d'enfant, un journal d'activité dépliable, un « Le sais-tu ? » et un bouton « Arrêter » bien visible. Le jeu reste jouable et se recharge à la fin. Le tour du compagnon continue si la page est fermée, mise en veille ou rechargée ; au retour, le studio se rattache au tour en cours (bandeau « connexion coupée » pendant la reconnexion) ou relit son résultat et recharge le jeu si une étape a été enregistrée. Seuls « Arrêter », la suppression du projet, l'arrêt du serveur et l'abandon d'un tour resté 6 h en attente du quota sans personne (GB-126) interrompent un tour. Le serveur écrit une ligne de journal structurée par tour (durée, outils, issue, tokens). Voir CONTRACTS.md, A.1.1.

## 10. Mode avancé : un vrai dialogue (GB-005)

Le mode guidé reste le mode par défaut. Un interrupteur « Mode avancé », libre pour l'enfant et mémorisé par projet, est dans le panneau de discussion. En mode avancé :

- **Discussion sans modifier le jeu** : une question (« comment marche la gravité ? ») obtient une réponse sans créer d'étape dans l'historique.
- **Plan à valider avant d'agir** : pour une demande importante, l'IA propose un plan en quelques points (outil `propose_plan`). L'enfant le **valide**, le **modifie** (en écrivant ses changements, l'IA propose alors un plan mis à jour) ou le **refuse**. Le jeu n'est modifié qu'après validation : le serveur interdit les écritures et annule toute modification tant qu'un plan ou une question est en attente. Une demande petite et claire (une couleur, un chiffre) est faite tout de suite. Après un plan validé, l'IA renvoie l'état de chaque point (outil `report_plan_status` : fait, ou pas fait avec la raison), affiché en liste cochée sous sa réponse ; un point non fait propose un bouton « Continuer » qui relance l'IA sur les points restants.
- **Questions de clarification** : l'IA pose une question avec des réponses en boutons (outil `offer_choices`) ; l'enfant peut aussi écrire librement.
- **Distinction visible** : un message qui a modifié le jeu porte la mention « Le jeu a changé », avec un lien vers l'étape de l'historique et vers ses changements ; une simple discussion porte « ton jeu n'a pas changé ».
- **Fichiers et code visibles** : un onglet « Fichiers » liste les fichiers de code (lecture seule) et montre les différences entre deux étapes quelconques de l'historique ; il renvoie vers « Voir et modifier le code expliqué » (section 9).
- Les requêtes automatiques (réparation après une erreur du jeu) agissent toujours directement, quel que soit le mode.

La conversation est enregistrée pour les deux modes ; aller à une étape antérieure de l'historique ne l'efface pas.

## 11. Hors périmètre du MVP

Multi-profils, export .zip, publication dans www-data, modération de contenu, génération d'images par IA.
