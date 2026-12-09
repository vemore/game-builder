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
- [ ] **GB-070, changement de thème** (par l'API tant que GB-098 n'est pas fait) : changement de style qui retire le thème, jeu en vue du dessus, jeu « Autre idée ».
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

## Méthode

- Le crochet de test est coupé sur l'instance déployée. Pour maintenir des touches ou provoquer un échec, lancer un serveur de test à part avec `GB_TEST_HOOK=1` et un dossier de données temporaire.
- Ne pas modifier les projets « Combat » et « Test ».
- Cocher chaque point vu ; tout défaut devient un nouveau ticket.
