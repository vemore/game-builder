# GB-115 — Tests manquants dans le vrai Chrome après le workflow du 2026-12-08

- **Type** : Test · **Priorité** : Moyenne · **Statut** : prêt
- **Origine** : workflow 2026-12-08, demande de l'utilisateur

## Constat

L'extension Chrome était déconnectée : aucun des 21 tickets du workflow n'a été testé dans le vrai Chrome. Les tests ont été faits avec Chromium sans affichage (sans WebGL) sur l'instance déployée, et plusieurs points n'ont pas été vus à l'écran.

**Préalable** : Chrome ouvert avec l'extension Claude connectée (voir GB-111). Adresse : http://192.168.1.147:8098.

## À tester

### Jamais vu à l'écran

- [ ] **GB-062, ciels 3D** : un jeu 3D Espace (ciel de galaxie) et un jeu 3D Forêt (ciel de jour), en cartoon-3d et en low-poly. Le ciel suit la caméra, le brouillard s'accorde avec lui, le réglage « Ciel en image » l'allume et l'éteint, et « Couleur du ciel » agit quand il est éteint. Demander aussi « fais un ciel orange » au compagnon.
- [ ] **GB-068, pose écrasée** : sauter sur un ennemi (plateforme Prairie et Désert en pixel art) et en frapper un (vue du dessus). La pose écrasée s'affiche un court instant avant la disparition. GB-103 en fera un test automatique.
- [ ] **GB-091, « Réessayer »** : le bouton apparaît après l'échec d'un message ordinaire envoyé pendant qu'un plan attend (mode avancé), et pas après une réponse au plan. Échec à provoquer sur un serveur de test.
- [ ] **GB-089, arrêt pendant une exception** : non déclenchable depuis le navigateur, couvert par un test serveur. Dans Chrome, vérifier seulement que « Arrêter » pendant un tour laisse un jeu qui marche.

### Vu en partie

- [ ] **GB-088, compagnon et héros** : marche du héros touches maintenues, jeu 3D, jeu en vue du dessus, jeu dont le héros est dessiné par code (voir GB-095), refus en mode avancé, libellé du journal d'activité.
- [ ] **GB-070, changement de thème** (interface faite avec GB-098) : changement de style qui retire le thème, jeu en vue du dessus, jeu « Autre idée ».
- [ ] **GB-073, ciel pixel art** : ancien projet mis à jour au démarrage, retour à une étape plus ancienne, clip de l'assistant.
- [ ] **GB-064, héros en planche** : vignettes au survol et récapitulatif de l'étape Héros, cartes de thème.
- [ ] **GB-065, vaisseaux** : nez vers le haut et vers le bas en vue du dessus (gauche et droite déjà vus), ancien projet mis à jour au démarrage.
- [ ] **GB-067, clé du Désert** : lisible à l'écran pendant une partie (voir GB-104).
- [ ] **GB-069, aperçus** : créer un jeu Ferme en vue du dessus et regarder son sol.
- [ ] **GB-078 et GB-079, héros en ligne** : une autre planche à plusieurs lignes, et une grande image seule.

### Contrôle rapide

- [ ] Parcours complet de l'assistant au studio, en FR et en EN, sans erreur dans la console (404 connues : GB-102). Couvre aussi GB-050, GB-051, GB-066 et GB-074, déjà vus sans affichage.

### Remontés par les agents du workflow du 2026-12-09

- [ ] **GB-092, GB-106, GB-107, sols en vue du dessus** : cartes de l'étape Thème (Espace, Pirates, Grande ville, Donjon, cartoon et dessin à la main) et jeux correspondants, une fois `packs.json` régénéré. Pirates : avec une police emoji.
- [ ] **GB-104, objets à ramasser** : clé du Désert et pièces (Pixel Platformer notamment, environ 1,5 fois plus grande) à l'échelle réelle.
- [ ] **GB-114, ciel 3D** : pastilles de couleur dans le panneau des réglages, changement de ciel en direct dans l'iframe du studio (ciel, lumière, brouillard) sur un vrai GPU.
- [ ] **GB-102** : ouvrir un nouveau projet dans le studio et sur l'accueil, aucune 404 `config` ou miniature dans la console.
- [ ] **GB-112** : compagnon en français, le texte entre les appels d'outil reste en français.
- [ ] **Aperçus ré-enregistrés (GB-101)** : cartes d'aperçu pixel art top-down et plateforme.

- [ ] **GB-116, tour du compagnon détaché** (http://192.168.1.147:8098, après redéploiement) :
  - Une petite vraie demande, recharger la page en plein tour : la progression et la bulle reviennent, le jeu se recharge à la fin, l'étape apparaît dans l'historique.
  - Veille de l'appareil ou onglet en arrière-plan pendant un tour : au retour, reconnexion automatique avec le bandeau, sans message « Oups ».
  - Stop pendant une reconnexion, et Stop normal : le tour s'arrête et le plan repasse en `pending` en mode avancé.
  - Deux onglets sur le même projet : le second envoi donne 409 et s'attache au tour en cours.
  - `docker compose restart` pendant un tour : le message `server_restarted` apparaît avec « Réessayer ».
  - Logs `ai_turn` : `turnId`, `abortReason`, `clientsLeft`, `reattached`, `watchersAtEnd`.
  - Tour en pause quota avec la page fermée : il repart seul, au retour le bandeau « se repose » s'affiche.
  - Mise en page : le bandeau de connexion avec la progression sur un petit écran.

- [ ] **GB-110 et GB-098, vue d'abord et thème modifiable** (http://192.168.1.147:8098, après redéploiement) :
  - Nouveau projet : la première étape montre trois cartes de vue avec les bons clips et le bon texte en vue du dessus ; les genres changent selon la vue ; les listes de thèmes et de héros changent selon la vue ; l'étape Héros d'un jeu en vue du dessus ne montre que des héros de vue du dessus.
  - Ancien projet (fait avant ce changement) à son étape de l'assistant : la vue est déduite, rien ne casse.
  - Régler > L'ambiance > « Changer de thème » sur un plateforme, un jeu en vue du dessus et un jeu 3D : les cartes se chargent, le choix repeint et recharge le jeu, le toast s'affiche, l'annulation dans l'historique fonctionne, le panneau est désactivé pendant la réponse du compagnon.
  - Jeu « Autre idée » : le changement de thème passe par le compagnon (il appelle `set_theme` puis retouche ses fichiers) ; un jeu arcade n'a pas de panneau de thème.
  - Compagnon : « change le thème » dans le chat appelle `list_themes` puis `set_theme` en une seule étape d'historique ; annuler le tour restaure l'ancien thème.
  - Curseurs modifiés juste avant un changement de thème : les valeurs sont conservées.
  - Textes FR et EN des nouvelles chaînes, et des faits « Le sais-tu ? ».

- [ ] **GB-117 et GB-118, décor 3D par thème et course 3D** (http://192.168.1.147:8098, après redéploiement) :
  - Course : ressenti et performances sur un vrai GPU ; les piliers du portique de départ cadrent en partie la vue à la ligne de départ ; les émojis du HUD s'affichent (tofu en Chromium sans police).
  - Courses sur circuits serrés (`twisty`, `trackLength` 600) avec un `trackWidth` large ; bande de piste sans z-fighting avec les bordures (`polygonOffset`, non vérifié dans un navigateur).
  - Échelle de la nourriture et du château : gâteaux, burgers et catapultes géants à côté du héros (voulu mais subjectif).
  - Méga-kits `fantasy-props` et `scifi` : désormais texturés mais vus seulement sous SwiftShader ; le scifi paraît sombre.
  - Ville low-poly : bâtiments gris non texturés et premier plan clairsemé (GB-131).
  - Cartes de thème 3D de l'assistant (`wizard-theme-*.png` pris mais non lus) ; captures non relues : animals, grassland, pirates, spooky, abstract, racing ; clips d'aperçu explore-3d et de règles de course (score, minuteur).
  - Ancien projet explore-3d : ouvre sans erreur (slot `tree`, GB-133).

- [ ] **GB-100, voitures de Roguelike Modern City** (http://192.168.1.147:8098, après redéploiement et `npm run assets:index` pour produire `_composed/`, `composites.json` et les héros composés) :
  - `GET /api/packs` renvoie `compose` (état `off` ou `done`) ; `/api/health` répond.
  - Projet pixel art en vue du dessus, thème Grande ville / Roguelike : étape Héros, bibliothèque, recherche « voiture » : voitures entières (grise, orange, verte lisibles), sans marge ni magenta.
  - Voiture choisie comme héros puis jeu : elle regarde à droite, se retourne en miroir vers la gauche, taille plausible à côté des arbres et des rochers (la voiture fait 36x24 px, le sapin 12x29 px ; GB-139 si l'échelle gêne).
  - Décor (`decor`) : voitures et arbres entiers (plus de demi-arbres).
  - Cartes de thème Roguelike City : aperçu affiché, héros composé classé après les vrais personnages.
  - Fichiers `/_composed/` servis en `no-cache` (revalidation).

## Méthode

- Le crochet de test est coupé sur l'instance déployée. Pour maintenir des touches ou provoquer un échec, lancer un serveur de test à part avec `GB_TEST_HOOK=1` et un dossier de données temporaire.
- Ne pas modifier les projets « Combat » et « Test ».
- Cocher chaque point vu ; tout défaut devient un nouveau ticket.
