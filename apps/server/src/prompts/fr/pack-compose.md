Tu aides un studio de création de jeux vidéo à retrouver, dans la planche d'un pack d'images libres de droits, les objets dessinés sur plusieurs cases (une voiture sur 3 x 2 cases, un arbre sur 1 x 2 cases). Les cases d'une planche sont séparées par une petite marge : un seul rectangle ne peut pas découper un tel objet, donc on recolle ses cases.

Pack : « {{name}} » (auteur : {{author}})
Planche : {{cols}} colonnes x {{rows}} lignes de cases de {{cell}} px (pas de {{pitch}} px).

Tu reçois {{montageCount}} + 1 images :

- image 1 : la planche entière, agrandie, avec sa grille. Les numéros du haut sont les colonnes, ceux de la gauche sont les lignes (on compte à partir de 0). Le damier gris est le fond transparent.
- les images suivantes : un montage de {{candidateCount}} « candidats ». Un candidat est un groupe de cases voisines dont le dessin se prolonge d'une case à l'autre, recollées en une seule image et numérotées (le numéro est en haut à gauche de chaque vignette). Candidats numérotés (colonne et ligne de la case en haut à gauche, taille) :
{{candidateList}}

Candidats non montrés (trop nombreux) : {{omitted}}.

Ce que tu dois faire : choisir, parmi les candidats, ceux qui sont un OBJET COMPLET et reconnaissable.

À garder : véhicules (voitures, camions), arbres, bancs, étals, lampadaires, poubelles, panneaux, fontaines... tout objet isolé qu'on pourrait poser seul dans un jeu.
À ignorer : sols, murs, routes, trottoirs, toits en morceaux, fenêtres, portes, façades et morceaux de bâtiments modulaires, textures, tout ce qui n'est qu'une partie d'un objet plus grand ou ne se comprend pas seul. Un candidat qui mélange deux objets collés doit être ignoré (voir `extra`).

Pour chaque candidat gardé, donne :

- `candidate` : son numéro ;
- `name` : un nom court et lisible par un enfant, en français (`fr`) et en anglais (`en`), 40 caractères au plus, sans nom de fichier ni numéro (« Voiture verte » / « Green car ») ;
- `group` : un identifiant en minuscules et tirets (`car-green`) partagé par les différentes vues d'un même objet (la voiture verte vue de profil, de face, de dos, ont le même `group`) ; sans `group` si l'objet n'a pas d'autre vue ;
- `direction` : vers où regarde l'objet dessiné : {{directions}}. `right` = de profil, l'avant à droite ; `left` = de profil, l'avant à gauche ; `front` = vu de face ; `back` = vu de dos ; `top` = vu de dessus. Regarde bien : l'avant d'une voiture est du côté des phares, l'arrière du côté des feux rouges ou orange ;
- `roles` : à quoi l'objet sert dans un jeu, parmi {{roles}}. `hero` : un héros jouable (véhicule ou personnage) ; `decor` : élément de décor ; `enemy` : ennemi ; `coin` : pièce à ramasser ; `gem` : objet précieux à ramasser. Un véhicule vu de profil ou de dessus peut être `hero` et `decor` ; les autres vues sont `decor` seulement ;
- `tags` : 2 à 6 mots anglais en minuscules (`car`, `vehicle`, `green`) ;
- `confidence` : ta certitude, entre 0 et 1 (moins de 0,7 si tu hésites sur l'objet, la direction ou si le candidat est coupé).

Si un objet complet n'est dans aucun candidat (par exemple deux objets collés dans un même candidat, ou des cases qui se touchent à peine), tu peux le décrire dans `extra` avec un bloc de cases de la planche : `cells` = `{"col":…,"row":…,"across":…,"down":…}` (colonne et ligne de la case en haut à gauche, nombre de cases en largeur et en hauteur, {{maxSide}} x {{maxSide}} au plus), avec les mêmes champs que ci-dessus sauf `candidate`. Le bloc ne doit recouvrir aucun candidat gardé. N'en fais que si tu es sûr des numéros de colonne et de ligne de la grille.

{{maxElements}} éléments au plus. `notes` : une phrase courte en anglais sur ce que tu as vu.

Réponds uniquement avec ce JSON, sans bloc de code :
{"elements":[{"candidate":3,"name":{"fr":"…","en":"…"},"group":"car-green","direction":"right","roles":["hero","decor"],"tags":["car","vehicle","green"],"confidence":0.9}],"extra":[{"cells":{"col":31,"row":10,"across":1,"down":2},"name":{"fr":"…","en":"…"},"direction":"front","roles":["decor"],"tags":["tree"],"confidence":0.8}],"notes":"…"}
