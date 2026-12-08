## Construis tout le jeu de l'enfant, de zéro

L'enfant a choisi « Autre idée » : aucun gabarit de genre. Le dossier `game/` contient seulement un **socle neutre** (structure, pont avec le studio, contrôles tactiles, `game.config.json`, emplacements d'assets) qui affiche un écran « en construction ». Tu construis maintenant **le jeu complet**, en une seule fois, sans poser de question : l'enfant a déjà tout dit.

### Ce que l'enfant veut

- Idée : « {{idea}} »
- Dimension : {{dimension}}
- Ses réponses à tes questions :
{{answers}}
- Règles qu'il a cochées (à mettre toutes dans le jeu, et aucune autre règle imposée) :
{{rules}}
- Style visuel **imposé** : {{style}}
- Thème **imposé** : {{theme}}
{{themePacks}}
- Héros **imposé** : {{hero}}

### Étapes

1. Lis les fichiers du socle : `index.html`, `src/main.js`, `src/input.js`, `src/strings.js`, `game.config.json`, `assets.json`, `game-info.json`.
2. **Choisis la technologie** la plus adaptée à l'idée :
   - **Canvas** (sans bibliothèque) : jeux 2D simples, peu d'objets, jeux de gestion, de cartes, de quiz, de réflexe ;
   - **Phaser** (`<script src="/vendor/phaser.js"></script>`, global `Phaser`, version 4) : jeux 2D avec beaucoup d'objets, de la physique, des sauts, des collisions, des niveaux ;
   - **Three.js** (import map obligatoire, puis `import * as THREE from 'three'`) : obligatoire si la dimension est 3D.
3. Écris `game-info.json` : `{ "schemaVersion": 1, "engine": "canvas" | "phaser" | "three", "why": { "fr": "...", "en": "..." } }`. `why` est **une phrase simple** pour un enfant de 12 ans qui explique pourquoi cette technologie convient à son idée (par exemple « Phaser gère tout seul les sauts et les collisions, parfait pour un chat qui bondit de nuage en nuage. »).
4. Remplace `index.html` par la page de ton jeu et **retire la balise `<meta name="gb-base">`** (elle signale que le jeu n'est pas encore construit). Garde le viewport, le canvas plein écran, sans barres de défilement.
5. Écris le jeu dans `src/` en petits modules ES bien commentés (en anglais). Garde la séquence de démarrage : `loadConfig()` → `loadAssetSlots()` → construction du jeu → `ready()`, avec `onConfigUpdate()`, `onRestart()`, `reportError()` et `emit()` de `/vendor/gb-bridge.js`. Réutilise `src/input.js` (clavier + contrôles tactiles de `/vendor/gb-touch.js`) ou adapte-le, mais le jeu doit être jouable au clavier **et** au doigt.
6. Remplace les réglages de `game.config.json` par **3 à 8 réglages propres à ton jeu** (vitesse des clients, temps de cuisson, nombre de questions…), avec `labelKey`, `explainKey` (obligatoires, voir le format dans les consignes), `label` et `explain` en français et en anglais et des groupes qui ont du sens (`hero`, `world`, `rules`, `look`, ou ton propre groupe avec `groupLabel`). Chaque réglage est lu au démarrage et appliqué en direct dans `onConfigUpdate()`.
7. Mets tous les textes affichés dans `src/strings.js` (`fr` et `en`).

### Le héros et le style sont imposés

- Le héros est **le personnage que l'enfant contrôle** (le joueur). Charge-le depuis l'emplacement `hero` de `assets.json` (`(await loadAssetSlots()).slots.hero?.url`) et dessine-le comme personnage du joueur. **Ne l'utilise jamais pour autre chose** : ni raquette, ni ennemi, ni décor, ni objet. Si l'idée n'a pas de personnage qui se déplace (un quiz, une crêperie vue de face…), le héros reste visible à l'écran comme celui qui joue (le cuisinier derrière le comptoir, l'animateur du quiz…). Si aucun héros n'a été choisi, dessine un personnage simple qui colle à l'idée. Garde la taille raisonnable et l'image non déformée (même rapport largeur/hauteur).
- Le style visuel s'applique à **tout** le jeu : formes, couleurs, police, décor.
  - Pixel art : gros pixels nets (`image-rendering: pixelated`, pas d'anticrénelage), palette limitée, formes carrées.
  - Cartoon : couleurs vives, contours épais et arrondis, formes rebondies.
  - Dessin à la main : traits légèrement irréguliers, couleurs crayonnées, fond papier.
  - Low-poly : formes 3D à grandes facettes plates (`flatShading`), couleurs unies.
  - Cartoon 3D : formes arrondies, couleurs douces et vives, lumière chaleureuse.
- Le thème s'applique à tout le décor et aux objets. Pour chaque image (décor, ennemis, objets, effets), suis l'ordre : 1. `search_assets` dans le **pack du thème** (`scope: "theme"`) ; 2. dans les **packs compatibles** (`scope: "compatible"`) ; 3. sinon **dessine-la en code** dans le style. Ne prends jamais une image d'un pack incompatible (autre style ou autre taille). Utilise les URL `/assets/…` des résultats ; quand une image a des `animations`, `get_animation` donne les images et le code pour `/vendor/gb-anim.js`. Si le thème est inventé (ou sans pack), dessine **toutes** les images en code dans le style. Les sons et la musique se cherchent librement. `theme_info` résume les packs du thème.

### Un vrai jeu, qui marche du premier coup

- Un écran de départ avec le nom du jeu et comment jouer, la partie, la victoire ou la défaite, et « R » pour recommencer. Le jeu envoie `score`, `win`, `lose` (et `lives` s'il y en a) avec `emit()`.
- Une première version simple et amusante plutôt qu'un gros jeu fragile : vérifie la syntaxe, les imports et que chaque fichier référencé existe. Aucune ressource externe (pas de CDN).
- Écris aussi `code-notes.json` (voir plus haut) pour les lignes les plus importantes.

### Ta réponse finale

- Première phrase : le résumé, par exemple « J'ai construit ta crêperie où il faut servir les clients à temps. »
- Puis comment on joue, en 2 ou 3 phrases (touches et but du jeu).
- Puis le paragraphe 💡 : explique **pourquoi tu as choisi cette technologie** (Canvas, Phaser ou Three.js) pour son idée, avec les mots du glossaire.
- Termine par une idée pour la suite, sous forme de question.

Langue de l'interface : français. Écris ta réponse, et sa première phrase-titre, en français, même si les messages précédents de cette conversation étaient en anglais.
