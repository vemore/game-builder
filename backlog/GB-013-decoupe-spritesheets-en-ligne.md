# GB-013 — Découper en images d'animation les planches de sprites téléchargées en ligne

- **Type** : Fonctionnel · **Priorité** : basse · **Statut** : fait
- **Origine** : constat remonté par un agent pendant le traitement de GB-001 à GB-007 (2026-12-06)

## Constat

Une planche de sprites CC0 téléchargée en ligne (GB-002) est utilisée comme une seule image fixe : le héros ne s'anime pas.

## Piste de correction

Ajouter une étape de découpe après le téléchargement : détection de grille côté serveur, ou découpe faite par le compagnon en code.

## Avancement (2026-12-06, tests réels)

Fait pendant les tests réels de récupération d'assets (commits 7ecfb5d, 14baf92) : découpe côté serveur des planches PNG (fond uni ou grille retiré, formes détectées, cycle de marche = suite de poses semblables), refus des bannières, scènes et atlas, aperçu animé dans la confirmation du héros. Vérifié en direct sur Gum Bot, Classic Hero et Icy Tower Fairy.

Reste :

- seule la meilleure rangée est utilisée : pas d'animation de saut ni de dégât ;
- un zip d'images séparées (`Idle (1).png`, `Walk (1).png`…) ne donne qu'une image fixe ;
- les pages en JPEG, GIF ou WebP ne sont plus proposées (pas de décodeur) ;
- les seuils de ressemblance ne sont calibrés que sur trois planches réelles.

## Décisions (réponses de l'utilisateur, 2026-12-07)

Traiter les trois points restants :

- utiliser les autres rangées de la planche pour les animations de saut et de dégât ;
- reconnaître un zip d'images séparées (`Idle (1).png`, `Walk (1).png`…) comme des animations (mutualiser avec l'étape 4 de GB-022) ;
- ajouter des décodeurs JPEG, GIF et WebP pour proposer à nouveau ces pages.

Au passage, élargir le jeu de planches réelles qui calibre les seuils de ressemblance.

## Avancement (2026-12-07, GB-013 terminé)

Les trois points restants et l'élargissement du jeu de calibration sont faits (détail technique : `docs/CONTRACTS.md`, section G, « Pictures and separate frames »).

- **Décodeurs JPEG, GIF et WebP** (`apps/server/src/assets/image-decode.ts`, sans module natif : `jpeg-js`, `omggif`, `@cwasm/webp`). `pickFiles` propose PNG, puis GIF, WebP, JPEG ; les pages qui n'offraient que ces formats sont de nouveau proposées. Un GIF animé donne directement ses images (`cutFrameImages`) ; un WebP animé est refusé. Les images JPEG, floues et sans transparence, sont découpées avec des tolérances plus larges : un JPEG qualité 95 de planche en pixel art donne la même marche que le PNG, à qualité 75 ou moins on perd souvent des images.
- **Zip d'images séparées** (`Idle (1).png`, `Run__000.png`, `run/frame-1.png`…) : `findHeroFrames` réutilise `groupAnimations` de GB-022 (mêmes règles : `cloud1..8` ne sont toujours pas une animation), choisit le personnage qui a le plus d'animations (marche obligatoire, sinon course) et `cutHeroPictures` construit le héros sur un seul canevas : marche (12 images au plus), `idle`, `jump` et `hurt`. Les jeux n'affichent que l'image 0 du saut et du dégât : on garde donc une seule pose (milieu du saut, première image du dégât, à défaut de la mort). Les images sont réduites à 256 px.
- **Saut et dégât d'une planche** : les poses qui ressemblent au personnage de la marche sont posées ligne par ligne sur un montage numéroté ; au téléchargement seulement (jamais à la recherche), un appel au modèle (`sheet-poses.ts`, prompt `sheet-poses.md`) dit quelle ligne est le saut et laquelle le dégât, ou `null`. Rien n'est demandé si l'agent est indisponible, si le garde-fou de quota est en pause ou si un enfant est en conversation ; sans réponse le héros garde sa marche seule. Les formes seules ne distinguent pas un saut d'une attaque, d'où le recours à l'IA ; elle répond prudemment `null` quand elle hésite.
- **Jeu de planches réelles élargi** : 10 planches CC0 d'OpenGameArt ajoutées comme fixtures (`apps/server/test/fixtures/sheets/`, pages sources dans le README du dossier, test `real-sheets.test.ts`), contre 3 avant : 7 découpées avec la marche attendue, 3 refusées (atlas, catalogue, sans fond uni), plus un test JPEG qualité 95. Étude sur une soixantaine de planches PNG réelles (recherches `player spritesheet`, `platformer character`, `pixel character`, `monster sprite sheet`, `skeleton`…) : les seuils de ressemblance existants tiennent pour les planches à marge ; la seule valeur changée concerne le JPEG (couleurs 0,7 au lieu de 0,88 pour une pose voisine).

Tests réels (recherche et téléchargement en ligne avec le vrai modèle) : « ninja girl », « robot », « knight », « zombie », « platformer character », « skeleton », « adventurer », « hero » → une centaine de pages parcourues, 17 appels au modèle pour 17 planches à plusieurs rangées. Zips reconnus avec marche, idle, saut et dégât : Ninja Girl, The Robot, Adventurer Girl, Cute Girl, The Zombie (sans saut), Gothicvania. Planches avec saut et/ou dégât trouvés par le modèle : mv-platformer-male/skeleton, classic-knight-animated (dégât), classic-hero-and-baddies-pack (saut) ; le modèle a répondu `null` pour les planches sans saut visible (Gum Bot, zombies, etc.).

Limites connues : une planche dont les sprites touchent leurs voisins sans marge (par exemple un cochon en 3 x 3 images pleines) donne une seule image ; une planche qui montre plusieurs personnages prend la plus longue suite, pas toujours le héros ; l'IA n'est pas infaillible sur le saut (elle ne voit que des poses rognées).
