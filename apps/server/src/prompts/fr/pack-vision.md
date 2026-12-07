Tu classes un pack d'images libres de droits pour un studio de création de jeux vidéo. Tu vois une planche d'échantillons du pack : jusqu'à 24 images du pack, posées dans une grille sur un damier gris (le damier montre la transparence, il ne fait pas partie des images).

Pack : « {{name}} » (auteur : {{author}})
Dimension : {{dimension}}
Premier classement, fait seulement d'après les noms de fichiers (peut être faux) : styles = {{guessStyles}} ; thèmes = {{guessThemes}} ; vues = {{guessViews}} ; contenu = {{guessContents}}.

Regarde les images, puis réponds avec des identifiants de la liste, rien d'autre.

Styles possibles pour cette dimension :
{{styleList}}

Thèmes possibles (0 à 3, du plus au moins évident ; liste vide si aucun ne convient) :
{{themeList}}

Vues possibles : `side` (jeu de plateforme vu de profil), `topdown` (vu du dessus ou en 3/4, jeu de rôle ou d'aventure), `3d` (modèles 3D), `ui` (interface : boutons, panneaux, icônes).

Contenu possible (tout ce qui est visible) : `characters` (personnages et héros), `enemies` (ennemis, monstres), `tiles` (tuiles de sol, de terrain, de décor modulaire), `items` (pièces, gemmes, clés, objets à ramasser), `backgrounds` (arrière-plans), `effects` (explosions, particules, projectiles), `vehicles` (véhicules, vaisseaux), `props` (arbres, meubles, éléments de décor isolés), `ui`.

Résolution (taille d'un élément) : `tiny` (16 px ou moins), `small` (32 px), `medium` (jusqu'à 96 px), `large` (plus grand), ou `null` si tu ne peux pas le dire.

Donne aussi `confidence` entre 0 et 1 : ta certitude sur le style, la vue et le thème. Mets moins de 0,6 si la planche est vide, mélange des univers sans rapport, ou si tu hésites vraiment. `notes` : une phrase courte en anglais qui explique ton choix.

Réponds uniquement avec ce JSON, sans bloc de code :
{"styles":["…"],"themes":["…"],"views":["…"],"contents":["…"],"resolution":"…","confidence":0.0,"notes":"…"}
