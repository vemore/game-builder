# GB-115 — Tests manquants dans le vrai Chrome après le workflow du 2026-12-08

- **Type** : Test · **Priorité** : Moyenne · **Statut** : prêt
- **Origine** : workflow 2026-12-08, demande de l'utilisateur

## Constat

L'extension Chrome était déconnectée : aucun des 21 tickets du workflow n'a été testé dans le vrai Chrome. Les tests ont été faits avec Chromium sans affichage (sans WebGL) sur l'instance déployée, et plusieurs points n'ont pas été vus à l'écran.

**Préalable** : Chrome ouvert avec l'extension Claude connectée (voir GB-111). Adresse : http://192.168.1.147:8098.

## À tester

### Jamais vu à l'écran

- [ ] **GB-062, ciels 3D** : un jeu 3D Espace (ciel de galaxie) et un jeu 3D Forêt (ciel de jour), en cartoon-3d et en low-poly. Le ciel suit la caméra, le brouillard s'accorde avec lui, le réglage « Ciel en image » l'allume et l'éteint, et « Couleur du ciel » agit quand il est éteint. Demander aussi « fais un ciel orange » au compagnon.
  - [x] Vu en Chrome (2026-12-09) : Espace cartoon-3d (galaxie spirale violette) et Forêt en low-poly puis en cartoon-3d (ciel de jour avec nuages) ; le ciel reste calé sur l'horizon quand le héros avance ; « Ciel en image » éteint donne un ciel uni de la « Couleur du ciel » (orange vu) ; le brouillard rejoint l'horizon.
  - [ ] Pas vu : Espace en low-poly ; « fais un ciel orange » demandé au compagnon sur un jeu 3D (fait seulement sur un plateforme : le ciel devient orange, étape « J'ai mis un ciel orange dans ton jeu »).
- [ ] **GB-068, pose écrasée** : sauter sur un ennemi (plateforme Prairie et Désert en pixel art) et en frapper un (vue du dessus). La pose écrasée s'affiche un court instant avant la disparition. GB-103 en fera un test automatique.
  - Non vérifié : la pose dure environ 330 ms, trop court pour une capture de l'outil (essai avec capture du canvas image par image, non concluant) ; en vue du dessus le coup d'épée n'a pas touché d'ennemi. Sur l'instance, le thème Désert n'est pas proposé en plateforme pixel art (`GET /api/themes` : grassland, space, scifi, abstract, farm, candy, food, industrial) : à clarifier dans GB-103.
- [ ] **GB-091, « Réessayer »** : le bouton apparaît après l'échec d'un message ordinaire envoyé pendant qu'un plan attend (mode avancé), et pas après une réponse au plan. Échec à provoquer sur un serveur de test.
  - Non vérifié : le serveur de test sans jeton ne produit pas de plan, et l'instance déployée ne permet pas de provoquer un échec.
- [x] **GB-089, arrêt pendant une exception** : non déclenchable depuis le navigateur, couvert par un test serveur. Dans Chrome, vérifier seulement que « Arrêter » pendant un tour laisse un jeu qui marche. Vu : « Arrêter » pendant une demande d'ennemi, le tour s'arrête (journal `outcome: aborted`, `abortReason: cancelled`), le jeu reste intact et jouable, pas de message d'erreur.

### Vu en partie

- [ ] **GB-088, compagnon et héros** (non testé : quota réservé à GB-116 et GB-110) : marche du héros touches maintenues, jeu 3D, jeu en vue du dessus, jeu dont le héros est dessiné par code (voir GB-095), refus en mode avancé, libellé du journal d'activité.
- [ ] **GB-070, changement de thème** (interface faite avec GB-098) : changement de style qui retire le thème, jeu en vue du dessus, jeu « Autre idée ».
- [ ] **GB-073, ciel pixel art** : ancien projet mis à jour au démarrage, retour à une étape plus ancienne, clip de l'assistant.
- [ ] **GB-064, héros en planche** : vignettes au survol et récapitulatif de l'étape Héros, cartes de thème.
- [ ] **GB-065, vaisseaux** : nez vers le haut et vers le bas en vue du dessus (gauche et droite déjà vus), ancien projet mis à jour au démarrage.
- [ ] **GB-067, clé du Désert** : lisible à l'écran pendant une partie (voir GB-104).
- [x] **GB-069, aperçus** : créer un jeu Ferme en vue du dessus et regarder son sol. Vu : jeu Ferme pixel art en vue du dessus créé dans l'assistant, sol d'herbe, arbres, cultures et poule ennemie ; la carte Ferme de l'étape Thème montre un sol vert avec fermier, poule et arbre.
- [ ] **GB-078 et GB-079, héros en ligne** : une autre planche à plusieurs lignes, et une grande image seule.

### Contrôle rapide

- [x] Parcours complet de l'assistant au studio, en FR et en EN, sans erreur dans la console (404 connues : GB-102). Couvre aussi GB-050, GB-051, GB-066 et GB-074, déjà vus sans affichage. Vu : deux parcours complets en FR (3D Espace cartoon, vue du dessus Ferme pixel art, six étapes jusqu'à « Créer mon jeu »), début d'un parcours en EN ; console sans erreur de l'application.

### Remontés par les agents du workflow du 2026-12-09

- [ ] **GB-092, GB-106, GB-107, sols en vue du dessus** (partiel : cartes pixel art Désert, Grande ville, Ferme, Donjon, Espace, Pirates, Château, Village vues avec un sol propre à chacune ; cartes cartoon et dessin à la main et jeux correspondants non vus) : cartes de l'étape Thème (Espace, Pirates, Grande ville, Donjon, cartoon et dessin à la main) et jeux correspondants, une fois `packs.json` régénéré. Pirates : avec une police emoji.
- [ ] **GB-104, objets à ramasser** : clé du Désert et pièces (Pixel Platformer notamment, environ 1,5 fois plus grande) à l'échelle réelle.
- [x] **GB-114, ciel 3D** : pastilles de couleur dans le panneau des réglages, changement de ciel en direct dans l'iframe du studio (ciel, lumière, brouillard) sur un vrai GPU. Vu : pastilles Mon thème / Jour / Coucher de soleil / Nuit / Espace avec leur dégradé ; « Coucher de soleil » change aussitôt ciel, lumière et brouillard dans l'iframe (WebGL réel).
- [x] **GB-102** : ouvrir un nouveau projet dans le studio et sur l'accueil, aucune 404 `config` ou miniature dans la console. Vu : accueil, création d'un projet, assistant et studio sur un serveur de test, console sans erreur de l'application (seules des erreurs d'une autre extension du navigateur), miniatures en 200.
- [x] **GB-112** : compagnon en français, le texte entre les appels d'outil reste en français. Vu sur trois tours (vitesse, ciel, thème) : « Je me prépare... », « J'écris mes notes... », « Je modifie les réglages de ton jeu » et les réponses finales, tout en français.
- [ ] **Aperçus ré-enregistrés (GB-101)** : cartes d'aperçu pixel art top-down et plateforme.

- [ ] **GB-116, tour du compagnon détaché** (http://192.168.1.147:8098, après redéploiement) :
  - [x] Une petite vraie demande, recharger la page en plein tour : la progression et la bulle reviennent, le jeu se recharge à la fin, l'étape apparaît dans l'historique. Vu : après rechargement, la progression (0:05, étape 3), le message de l'enfant et la bulle sont revenus, la réponse s'est affichée à la fin, l'étape 7 est dans l'historique.
  - [ ] Veille de l'appareil ou onglet en arrière-plan pendant un tour : au retour, reconnexion automatique avec le bandeau, sans message « Oups ». Non testé : la veille du PC de l'utilisateur ne se provoque pas à distance.
  - [ ] Stop pendant une reconnexion, et Stop normal : le tour s'arrête et le plan repasse en `pending` en mode avancé. Stop normal vu en mode simple (tour arrêté, jeu inchangé) ; reconnexion et plan `pending` non testés.
  - [ ] Deux onglets sur le même projet : le second envoi donne 409 et s'attache au tour en cours. Seul le 409 est vérifié (curl pendant un tour : `busy`, HTTP 409) ; l'attache du second onglet n'a pas été vue.
  - [ ] `docker compose restart` pendant un tour : le message `server_restarted` apparaît avec « Réessayer ». Non testé : le conteneur déployé n'est pas redémarré pendant la session.
  - [x] Logs `ai_turn` : `turnId`, `abortReason`, `clientsLeft`, `reattached`, `watchersAtEnd`. Vus : `reattached: 1` après le rechargement en plein tour, `abortReason: cancelled` après Stop.
  - [ ] Tour en pause quota avec la page fermée : il repart seul, au retour le bandeau « se repose » s'affiche. Non testé : la pause quota ne se provoque pas.
  - [ ] Mise en page : le bandeau de connexion avec la progression sur un petit écran. Non testé : fenêtre non redimensionnée ; la progression sur grand écran est correcte.

- [ ] **GB-110 et GB-098, vue d'abord et thème modifiable** (http://192.168.1.147:8098, après redéploiement) :
  - [x] Nouveau projet : la première étape montre trois cartes de vue avec les bons clips et le bon texte en vue du dessus ; les genres changent selon la vue ; les listes de thèmes et de héros changent selon la vue ; l'étape Héros d'un jeu en vue du dessus ne montre que des héros de vue du dessus. Vu : trois cartes (2D de côté, 2D vue du dessus, 3D) avec clips ; genres 3D = Course 3D, Exploration 3D, Autre idée ; vue du dessus = Aventure, Arcade, Autre idée ; thèmes pixel art vue du dessus (Désert, Grande ville, Ferme, Donjon, Espace, Pirates, Château, Village) différents des thèmes 3D ; héros pixel art vue du dessus seulement. Cartes de thème 3D : voir GB-143 et GB-144.
  - [ ] Ancien projet (fait avant ce changement) à son étape de l'assistant : la vue est déduite, rien ne casse. Non testé : pas de projet ancien à une étape de l'assistant.
  - [ ] Régler > L'ambiance > « Changer de thème » sur un plateforme, un jeu en vue du dessus et un jeu 3D : les cartes se chargent, le choix repeint et recharge le jeu, le toast s'affiche, l'annulation dans l'historique fonctionne, le panneau est désactivé pendant la réponse du compagnon. Vu sur un jeu 3D (Forêt vers Village : cartes, repeinte, rechargement, toast « Nouveau thème : Village. Tu peux revenir en arrière dans l'historique. », voir GB-143) et bouton désactivé pendant un tour du compagnon. Non testé : plateforme, vue du dessus, annulation dans l'historique.
  - [ ] Jeu « Autre idée » : le changement de thème passe par le compagnon (il appelle `set_theme` puis retouche ses fichiers) ; un jeu arcade n'a pas de panneau de thème. Non testé.
  - [ ] Compagnon : « change le thème » dans le chat appelle `list_themes` puis `set_theme` en une seule étape d'historique ; annuler le tour restaure l'ancien thème. Vu : `list_themes` puis `set_theme` en une seule étape (« J'ai passé ton jeu en thème désert, avec un sol couleur sable ») ; le Désert n'existant pas en plateforme pixel art, le compagnon est passé par le thème inventé avec un texte (sable, grès, cactus), sans décor de pack. Annulation du tour non testée.
  - [ ] Curseurs modifiés juste avant un changement de thème : les valeurs sont conservées. Non testé.
  - [x] Textes FR et EN des nouvelles chaînes, et des faits « Le sais-tu ? ». Vu : bascule EN sur l'accueil, la fenêtre de création et la première étape (« How will your game be seen? », « Did you know? ») ; FR relu sur tout le parcours.

- [ ] **GB-117 et GB-118, décor 3D par thème et course 3D** (http://192.168.1.147:8098, après redéploiement) :
  - [x] Course : ressenti et performances sur un vrai GPU ; les piliers du portique de départ cadrent en partie la vue à la ligne de départ ; les émojis du HUD s'affichent (tofu en Chromium sans police). Vu : course low-poly Ville, 144 images par seconde, émojis du HUD lisibles, les deux piliers du portique encadrent la vue au départ (celui de gauche empiète un peu), bordures rouges et blanches nettes, aucune erreur.
  - [ ] Courses sur circuits serrés (`twisty`, `trackLength` 600) avec un `trackWidth` large ; bande de piste sans z-fighting avec les bordures (`polygonOffset`, non vérifié dans un navigateur).
  - [ ] Échelle de la nourriture et du château : gâteaux, burgers et catapultes géants à côté du héros (voulu mais subjectif).
  - [ ] Méga-kits `fantasy-props` et `scifi` : désormais texturés mais vus seulement sous SwiftShader ; le scifi paraît sombre.
  - [ ] Ville low-poly : bâtiments gris non texturés et premier plan clairsemé (GB-131).
  - [ ] Cartes de thème 3D de l'assistant (`wizard-theme-*.png` pris mais non lus) ; captures non relues : animals, grassland, pirates, spooky, abstract, racing ; clips d'aperçu explore-3d et de règles de course (score, minuteur).
  - [ ] Ancien projet explore-3d : ouvre sans erreur (slot `tree`, GB-133).

- [ ] **GB-100, voitures de Roguelike Modern City** (http://192.168.1.147:8098, après redéploiement et `npm run assets:index` pour produire `_composed/`, `composites.json` et les héros composés) :
  - `GET /api/packs` renvoie `compose` (état `off` ou `done`) ; `/api/health` répond.
  - Projet pixel art en vue du dessus, thème Grande ville / Roguelike : étape Héros, bibliothèque, recherche « voiture » : voitures entières (grise, orange, verte lisibles), sans marge ni magenta.
  - Voiture choisie comme héros puis jeu : elle regarde à droite, se retourne en miroir vers la gauche, taille plausible à côté des arbres et des rochers (la voiture fait 36x24 px, le sapin 12x29 px ; GB-139 si l'échelle gêne).
  - Décor (`decor`) : voitures et arbres entiers (plus de demi-arbres).
  - Cartes de thème Roguelike City : aperçu affiché, héros composé classé après les vrais personnages.
  - Fichiers `/_composed/` servis en `no-cache` (revalidation).

## Passe Chrome du 2026-12-09

Non testés faute de temps ou de moyen (cases laissées vides) : GB-070, GB-073, GB-064 (vignettes au survol), GB-065, GB-067, GB-078 et GB-079, GB-104, aperçus GB-101, GB-100 (voitures Roguelike, il faut `npm run assets:index` pour `_composed/`), points de GB-117 et GB-118 hors la course, et ce qui est noté « non testé » ci-dessus. Défauts trouvés : GB-143 et GB-144. Les projets « QA … » créés sur l'instance déployée (`QA Compagnon`) sont à supprimer à la main ; ceux du serveur de test ont disparu avec son dossier temporaire.

## Deuxième passe Chrome du 2026-12-09 (orchestrateur)

Projets créés par l'API puis vus dans le vrai Chrome (WebGL réel), console sans erreur de l'application :

- [x] **GB-092 / GB-106 / GB-107, jeux** : Espace, Pirates et Grande ville en pixel art vue du dessus ont un sol propre (plus de jaune rayé ni de bandes). Cartes de thème vue du dessus relues : Pirates uni lavande, Donjon sans murs. Mais la carte du monde est la même pour tous les thèmes : voir **GB-145**.
- [x] **GB-104, pièces** : plateforme Prairie pixel art, pièces lisibles et de taille raisonnable (clé du Désert non revue).
- [x] **GB-100, voitures** : recherche « voiture » à l'étape Héros (Grande ville, pixel art, vue du dessus) : voitures grise, orange et verte entières sous « Héros de ton thème », sans marge ni magenta ; la voiture orange choisie comme héros s'affiche entière dans le jeu, taille plausible. Décor composé non aperçu à l'écran.
- [x] **GB-098, vue du dessus** : Régler > L'ambiance > Changer de thème, Grande ville → Désert : le jeu est repeint et rechargé, le héros voiture est gardé. Le curseur s'appelle encore « Couleur de l'herbe » en Désert (mineur).
- [x] **GB-118, course en ville** : décor de ville reconnaissable (immeubles, maisons, feux, glissières) ; accélérer tout droit sort de la piste et « Retour sur la piste ! » replace la voiture. Les bâtiments au bord de l'écran penchent (perspective de la caméra inclinée, pas un défaut).
- [x] **GB-117, Village cartoon-3d** : maisons, moulin, chariot ; Forêt → Village par l'API redonne bien un village. GB-143 ne se reproduit donc pas en cartoon-3d (voir le ticket). Îlots vides : GB-134 confirmé.

## Méthode

- Le crochet de test est coupé sur l'instance déployée. Pour maintenir des touches ou provoquer un échec, lancer un serveur de test à part avec `GB_TEST_HOOK=1` et un dossier de données temporaire.
- Ne pas modifier les projets « Combat » et « Test ».
- Cocher chaque point vu ; tout défaut devient un nouveau ticket.

## Passe Chrome du 2026-12-11

- [x] Vu en Chrome (2026-12-11) : Espace low-poly (ciel de galaxie violet visible dans un jeu explore-3d) ; « fais un ciel orange » sur un jeu 3D Village : le compagnon passe le ciel en orange (réponse en français, ciel, horizon et brouillard orange dans l'iframe).
- [x] Vu en Chrome (2026-12-11) : panneau Régler d'un jeu vue du dessus : libellé « Obstacles » selon la forme de carte (Arbres et rochers, Objets de la ville, Cactus et rochers, Astéroïdes, Caisses et piliers, Obstacles), « Nombre de mares » seulement pour prairie et dunes, valeur conservée (4) en changeant de forme (GB-149). Décor 3D Ville : feu, cône et benne visibles dans les rues. Héros Monster Builder (bibliothèque déjà ré-indexée, `/api/heroes` renvoie les monstres avec images `walk`) affiché dans un jeu vue du dessus.
- Non vérifié : animation de marche des monstres (touche maintenue impossible avec l'outil Chrome, crochet de test coupé sur l'instance), GB-088, GB-070, GB-073, GB-064, GB-065, GB-067, GB-078/079 (demandent des tours du compagnon longs ou un serveur de test avec jeton/crochet, non lancés dans cette passe). Les projets « QA12 … » créés sur l'instance sont à supprimer à la main.
