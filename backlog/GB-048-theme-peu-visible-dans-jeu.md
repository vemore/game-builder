# GB-048 — Le thème choisi se voit à peine dans le jeu généré

- **Type** : Fonctionnel · **Priorité** : moyenne · **Statut** : fait
- **Origine** : test Chrome de l'étape GB-022-E (workflow GB-022, 2026-12-07)

## Constat

- Plateforme pixel art, thème « Ferme » : le `assets.json` généré ne contient que le héros et `theme=farm`. Aucun ennemi, pièce ou gemme n'est pris dans les packs du thème, donc le jeu ressemble à un jeu sans thème.
- Vue de dessus cartoon, thème « Animaux » : l'ennemi est `flyMan_fly.png` (un humain volant, kenney-jumper-pack) et la gemme est `block_coin.png`, dessinée comme une caisse orange. Aucun des deux ne va avec le thème, et aucun emplacement animé (slime, abeille) n'est choisi.
- `/api/heroes?theme=farm&style=pixel-art` : 10 héros compatibles, 50 sans lien, dont des aliens cartoon et des héros 3D en cube. Il n'y a pas de groupe « Héros de ton thème » et la liste n'est pas classée par style.
- Les cartes de thème « Monde des bonbons », « Cuisine » et « Usine » (pixel art, plateforme) ne montrent qu'une bande de tuiles, sans héros ni ennemi. La carte « Science-fiction » (vue de dessus cartoon) montre une prairie verte.

## Piste de correction

- Remplir les emplacements du gabarit (ennemi, objets, décor) d'abord dans les packs du thème, puis dans les packs compatibles, en préférant les animations, avec une correspondance par rôle (enemy, collectible…).
- Dans l'étape héros, classer les héros par thème, puis par style compatible, puis les autres, chaque groupe ayant son titre. Le choix reste libre (décision 6 de GB-022).
- Pour chaque thème, choisir une scène d'aperçu qui montre vraiment le thème (héros, ennemi et objets du pack). Sinon, compléter avec des packs compatibles.

## Avancement

- 2026-12-07, **fait** (revérifié contre le code d'après GB-022 : le constat tenait toujours, les packs pixel art nomment leurs images `tile_0108.png`, donc la recherche par noms ne trouvait rien) :
  - **Rôles choisis à la main** : `packages/shared/src/pack-roles.ts` (`PACK_ROLE_ITEMS`) liste, pour 13 packs aux fichiers numérotés ou ambigus (tiny-farm, tiny-dungeon, tiny-town, tiny-battle, monochrome-pirates, pixel-shmup, les 3 extensions pixel-platformer, topdown-shooter, animal-pack-redux, jumper-pack, scribble-dungeons), les images ou animations qui jouent `enemy`, `coin`, `gem` et `decor` (relevé en regardant les planches). Les packs aux noms parlants (`coin_gold`, `slime-walk`, `bush`) passent par la recherche par noms, améliorée (mots camelCase, mots refusés : tuiles, blocs, humains, mains).
  - **Remplissage des emplacements** (`theme-slots.ts`) : étapes = packs du thème qui montrent la vue du jeu, autres packs du thème, packs compatibles de la même vue ; à chaque étape les animations avant les images fixes, les choix à la main avant la recherche par noms ; une image ne sert qu'un emplacement. Nouveaux emplacements `decor`, `decor2`, `decor3` (décor, packs du thème seulement) dans `platformer-2d` et `topdown-2d` : le décor se pose sur le sol (plateforme) ou remplace une fleur sur quatre (vue du dessus). Mesuré sur les données déployées : Ferme (plateforme) = poule, citrouille, tournesol et 3 plantes de la ferme ; Animaux (vue du dessus) = serpent, pièce animée et carotte ; Science-fiction = robot, pièce, cristal, caisses et rocher.
  - **Héros** : `GET /api/heroes?theme&style` classe thème > packs compatibles et de même style > autres ; l'étape affiche trois groupes titrés (« Héros de ton thème », « Dans le même style », « Autres héros »), le choix reste libre.
  - **Aperçus de thème** : la scène montre le héros, un ennemi, des objets et du décor choisis comme dans le jeu (`ThemePreview` : `enemy`, `items`, `decor` remplacent `extras`), complétés par une animation des packs si besoin ; sans héros dans le thème ni les packs compatibles, un héros d'un pack de même style (différent selon le thème).
  - Limites : les extensions pixel-platformer n'ont aucun ennemi (les thèmes Bonbons, Cuisine, Usine gardent l'ennemi dessiné du gabarit) ; `pico-8-platformer` a des tuiles à fond opaque, non utilisées ; les animaux de la ferme et d'`animal-pack-redux` sont des images fixes.

- 2026-12-07, retour du testeur navigateur : dans « Dans la bibliothèque », chaque groupe de héros était une colonne étroite (~100 px) avec sa propre barre de défilement. Cause : `.hero-picker` aligne ses enfants au début (`justify-items: start`), donc `section.hero-group` rétrécissait à son contenu. Corrigé : groupes en pleine largeur (`.hero-group { width: 100% }`) dans une seule zone de défilement (`.hero-groups`), grille qui s'enroule ; test de non-régression dans `HeroStep.test.tsx`. Ce défaut venait bien de GB-048 (groupes ajoutés) et n'existait pas avant.

- 2026-12-07, retour du testeur navigateur (jeu Candy : couleurs ternes, traînées bleu pâle au milieu de l'écran) : **pas un défaut de GB-048, comportement voulu du gabarit**. Vérifié dans le code : le fond du gabarit `platformer-2d` est dessiné par `textures.js` (`drawSky`, `drawHills`, `drawClouds`) à partir des seuls réglages `skyColor` (`#8fd3ff`) et `groundColor` (`#5cc15a`) ; en pixel art la crête des collines est arrondie par pas de 8 px, ce qui donne des bandes horizontales, et les collines sont un mélange ciel/sol éclairci, donc peu contrastées sur le dégradé de ciel. GB-048 n'a modifié ni ces fonctions ni les réglages (il ajoute seulement `buildDecor`, profondeur -4, devant les collines à -20). Aucun emplacement du thème ne remplace le fond. Le même rendu apparaît dans tout jeu de plateforme pixel art, avec ou sans thème. Aucune correction faite ici.
