# GB-022 — Exploiter les packs d'assets entiers : animations et thèmes cohérents

- **Type** : Fonctionnel · **Priorité** : moyenne · **Statut** : en cours
- **Origine** : question de l'utilisateur du 2026-12-07 (« comment se passe l'import d'asset téléchargé ? »)

## Constat (état au 2026-12-07)

Trois chemins d'import coexistent, et seul le héros profite des animations :

1. **Packs CC0 sélectionnés** (`assets-tools/sources.json`, téléchargés par `npm run assets:setup`) : chaque fichier devient une entrée isolée de `data/assets/manifest.json` (id, chemin, `kind`, tags tirés des tags du pack, des dossiers et du nom de fichier). Le pack n'existe plus en tant que tel : seul le champ `library` en garde la trace.
2. **Index des héros** (`assets-tools/src/lib/heroes.mjs`) : pour les packs connus, des règles écrites pack par pack regroupent les images en animations `idle` / `walk` / `jump` / `hurt`. C'est le seul endroit où des images d'animation sont reconnues comme telles.
3. **Héros cherché en ligne** (`apps/server/src/assets/online-source.ts`, `sprite-sheet.ts`) : la planche est découpée côté serveur, mais seule la meilleure rangée sert (cycle de marche). Voir GB-013 pour ce qui reste.

Conséquences :

- **Ennemis, objets, décors** : leurs images d'animation (`slimeWalk1.png`, `slimeWalk2.png`…) sortent de `search_assets` comme des images séparées, sans lien entre elles. L'IA peut les animer si elle devine la suite, mais rien ne l'y aide. Les planches de sprites et atlas des packs (fichiers XML ou JSON de Kenney) ne sont pas exploités.
- **Thème** : les 5 styles (`STYLE_IDS`) ne sont reliés à aucun pack. L'IA cherche des assets « du style » par tags et peut mélanger des packs aux rendus incompatibles (pixel art 16 px à côté de cartoon HD). Aucun pack n'est proposé comme thème complet (« Forêt enchantée », « Espace »…) pour habiller un jeu de façon homogène.

## Décisions (réponses de l'utilisateur, 2026-12-07)

1. **Source** : seulement les packs choisis par les développeurs (`sources.json`). Pas d'import de pack par l'enfant.
2. **Thème = sous-catégorie du style** : après « Pixel art », l'enfant choisit un thème. Un thème vient d'un pack existant, ou est généré (dessiné en code par le compagnon) quand aucun pack ne convient.
3. **Classement automatique au téléchargement** : d'abord par les noms (fichiers, dossiers, tags du pack), puis par l'IA qui regarde les images (vision) pour déduire style, thème, vue et contenu.
4. **Mélange autorisé** : le jeu pioche d'abord dans le pack du thème, puis dans les packs marqués compatibles (même style, même résolution, même vue) ; quand rien n'existe, le compagnon génère l'image dans le style.
5. **Animations à la demande** : toutes les animations des packs sont exposées (ennemis, objets, effets, décor), et le compagnon sait en ajouter quand l'enfant le demande (« fais tourner la pièce »).
6. **Héros** : l'étape héros propose en premier les héros compatibles avec le thème, mais le choix reste libre (bibliothèque, en ligne, dessin, photo).
7. **Sons** : hors du thème.
8. **Aperçu** : chaque thème est montré par une petite scène animée, comme les aperçus de style (GB-019).
9. **Taille** : passer au profil de téléchargement complet (`assets:download:full`), sans limite de place.

## Découpage proposé

1. **Profil complet** : le déploiement télécharge `assets:download:full` ; vérifier la durée et que l'indexation tient.
2. **Index des packs** : `data/assets/packs.json` (schéma zod dans `packages/shared`) avec, par pack : style (`STYLE_IDS`), thèmes, vue (côté, dessus, 3D), résolution, contenu (personnages, ennemis, tuiles, objets, interface), compatibilités calculées entre packs.
3. **Classement automatique** : une passe par les noms au téléchargement, puis une passe vision par Claude sur une planche d'échantillons du pack (résultat mis en cache par somme de contrôle du pack, garde-fou de quota). Les packs dont le classement est incertain sont signalés.
4. **Animations pour tout le manifest** : généraliser le regroupement de `heroes.mjs` (suites numérotées, `Walk (1).png`, planches avec le découpage de `sprite-sheet.ts`, atlas XML/JSON) ; nouvelle entrée d'animation avec ses images et une cadence par défaut.
5. **Outils de l'IA** : `search_assets` filtre par pack, thème et compatibilité et renvoie les animations ; le prompt de génération impose l'ordre pack du thème → packs compatibles → génération, et explique comment animer à la demande.
6. **Assistant** : étape « Thème » sous le style, avec aperçus en scène animée et une option « Thème inventé » (généré) ; l'étape héros met en premier les héros du thème.
7. **i18n** : noms des thèmes en FR et EN.

## Ajouts (2026-12-07)

- Repris de GB-012 : avec « Autre idée », l'IA propose le thème adapté à l'idée.
- Repris de GB-019 : chaque style est lié à ses propres packs, ce qui sert aussi à différencier les aperçus de style.

Lié à GB-013 (découpe des planches en ligne), GB-019 (aperçus de style) et GB-012 (style adapté à l'idée).

## Avancement

- 2026-12-07 : plan d'implémentation en 5 étapes (A : profil complet et index des packs ; B : classement par vision ; C : animations ; D : outils de l'IA ; E : étape « Thème » de l'assistant), voir [docs/plans/GB-022.md](../docs/plans/GB-022.md).
- 2026-12-07, **étape A faite** (profil complet, index des packs v2, classement par les noms) :
  - Le conteneur télécharge et indexe seul le profil `full` (`deploy/start.mjs`, `GB_ASSETS_PROFILE=full` dans les deux `docker-compose.yml`, `sharp` installé dans l'image). Mesuré dans le conteneur déployé : 63 packs téléchargés (652 Mo extraits) et indexation avec 1198 miniatures en **2 min 17 s** (08:06:31 à 08:08:48, aucun échec) ; redémarrage suivant : 20 s (rien à télécharger). `data/assets` : 1,1 Go pour 128 packs. Le serveur reste disponible pendant le téléchargement, mémoire au repos 126 Mo sur 2 Go.
  - Verrou des hashes : les 58 nouvelles lignes du profil complet sont commitées dans `assets-tools/checksums.lock.json` ; dans un dépôt en lecture seule les nouveaux hashes vont dans `data/assets/_downloads/checksums.local.json` (`lib/lock.mjs`, testé).
  - `data/assets/packs.json` v2 (`PackIndexSchema`, `packages/shared/src/themes.ts`) : 128 packs (100 `theme`, 16 `support`, 7 `ui`, 5 `audio`), 37 inutilisables (Quaternius en FBX seul), **5 incertains** (`kenney-coaster-kit`, `kenney-light-masks`, `kenney-mini-arena`, `kenney-minigolf-kit`, `quaternius-rpg-pack`) ; 7 corrections `classify` dans `sources.json` (vues ou style que les noms ne donnent pas). **40 thèmes** : pixel-art 12, cartoon 5, hand-drawn 3, low-poly 4 (les seuls glTF : les 3 mégakits Quaternius), cartoon-3d 16. Les combinaisons minces sont hand-drawn (grassland, dungeon, desert, un pack chacune) et cartoon (surtout grassland).
  - `manifest.json` du profil complet : 20 496 entrées, 7,5 Mo ; copie `manifest.json.gz` de 246 Ko servie en `Content-Encoding: gzip`. L'indexation seule (sans miniatures) prend environ 1 s.
  - `GET /api/packs?uncertain=1` (packs, thèmes, état du téléchargement). Reste pour les étapes suivantes : vision (B), animations (C), outils et prompts (D), assistant (E).
- 2026-12-07, **étape B faite** (classement par vision, Claude regarde une planche d'échantillons par pack) :
  - Tâche de fond dans le serveur (`apps/server/src/assets/pack-vision.ts`, `pack-sample.ts`), cache `data/state/pack-vision.json` par somme de contrôle du pack et version du prompt, fusion en mémoire dans l'index (`mergeVision`, `themes.ts`) ; `packs.json` reste la passe par les noms. `GET /api/packs` ajoute `vision { state, done, total, pausedUntil?, reason? }`. Détails dans CONTRACTS I.4. Variables : `GB_PACK_VISION` (`off`), `GB_PACK_VISION_MODEL`, `GB_PACK_VISION_INTERVAL_S` (20), `GB_PACK_VISION_DAILY_MAX` (150). CLI de relecture : `npm run classify-packs -w @game-builder/server -- [--only id] [--force]`.
  - L'image passe bien par le jeton OAuth (Agent SDK, message utilisateur en flux avec bloc `image`) : un appel dure 2 à 4 s, environ 2 100 jetons d'entrée et 150 de sortie.
  - Passe réelle sur le conteneur déployé (profil `full`, 128 packs) : **79 candidats** (thème, support ou interface, utilisables ou 2D, hors corrections `classify`), **76 appels** en 25 min (intervalle de 20 s, aucun échec, aucune pause de quota), **3 sans échantillon** (les 3 mégakits Quaternius en glTF n'ont pas d'image d'aperçu : classement par les noms seul, pas de retrait des thèmes). 6 packs avaient une confiance sous 0,6.
  - Relecture de la liste des incertains : la vision voit « low-poly » là où les noms disent « cartoon-3d » pour 8 kits 3D de Kenney (même famille graphique), ce qui les retirait des thèmes (`style-mismatch`). 10 corrections `classify` ajoutées dans `sources.json` (8 kits en `cartoon-3d`, `kenney-fantasy-town-kit` thème `town`, `kenney-1-bit-pack` thème `dungeon`). Résultat final : 128 packs, **66 classés par la vision**, 17 corrigés à la main, 45 par les noms (audio, interface sans échantillon, FBX seul) ; **6 incertains** (`kenney-coaster-kit`, `kenney-light-masks`, `kenney-mini-arena`, `kenney-minigolf-kit`, `kenney-desert-shooter-pack`, `quaternius-rpg-pack` ; `coaster`, `light-masks`, `mini-arena` et `minigolf` n'ont pas de thème naturel, `desert-shooter` reste à revoir à l'œil). **44 thèmes** (pixel-art 12, cartoon 7, hand-drawn 3, low-poly 4, cartoon-3d 18), contre 40 après l'étape A : la vision a rattaché des packs sans thème et ajouté des thèmes cartoon.
  - Écart au plan : un pack sans échantillon ou en échec garde son classement par les noms (il n'est pas marqué incertain pour autant, sinon les mégakits glTF sans aperçu disparaîtraient des thèmes) ; 5 échecs d'affilée mettent la tâche en pause 30 min. Le script `apps/server/scripts/classify-packs.mjs` du plan est devenu `apps/server/src/classify-packs.ts` (compilé en `dist/classify-packs.js`).
- 2026-12-07, **étape C faite** (animations pour tout le manifest) :
  - `data/assets/animations.json` (`AnimationIndexSchema`, `packages/shared/src/animations.ts`, module feuille comme `themes.ts`) : une entrée par animation (images dans l'ordre, rectangles pour les atlas et planches, cadence par défaut, boucle). Regroupement dans `groupAnimations` (pur, réutilisable par GB-013) : suites numérotées (seulement avec un mot d'action dans le nom ou le dossier, donc `cloud1..8`, `bush1..4`, `emote_dots1..3` ne sont pas regroupés), images `nom_a` / `nom_b`, paires `base` + `base_move`, poses isolées (`_dead`, `_hit`...) des sujets animés, atlas Kenney XML / TXT et TexturePacker JSON (UTF-8 ou UTF-16), planches sans atlas découpées par le nouvel export `sheetFrameRects` de `sprite-sheet.ts` (rectangles seulement, fond transparent exigé). Les fichiers libres l'emportent sur les mêmes noms dans un atlas ; les dossiers `Double` / `Retina` sont ignorés. Détail : `docs/CONTRACTS.md` I.5.
  - Lecteur de jeu `templates/_shared/gb-anim.js` (`/vendor/gb-anim.js`, `VENDOR_URLS.anim`) pour Phaser (`loadAnimation`, rectangles ajoutés comme images de la texture) et canvas (`loadAnimationFrames`, `drawAnimationFrame`), images centrées en bas. `GET /api/animations?library=&subject=&action=&q=&limit=` et `AnimationIndex` côté serveur (`get`, `forPath`, `search`) pour les étapes D et E. `packs.json` donne `animations` par pack. Les empreintes des aperçus ont été rafraîchies (`previews:record --rehash`, le rendu ne change pas).
  - Mesuré sur la bibliothèque complète (128 packs, conteneur déployé) : **170 animations dans 5 packs** (`kenney-platformer-pack-redux` 76, `kenney-new-platformer-pack` 63, `kenney-platformer-art-deluxe` 19, `kenney-jumper-pack` 11, `kenney-space-shooter-redux` 1), par règle : 112 paires et poses, 29 suites numérotées, 29 images à lettres, 0 atlas, 0 planche. Index complet (hors miniatures) : environ 1 s, 7 planches candidates lues. Les autres packs Kenney ne contiennent pas d'animation (tuiles, interface, 3D) ; leurs atlas décrivent les mêmes fichiers que les images libres, donc rien de plus. Les atlas et planches sont couverts par des tests (fixtures réalistes) mais, dans les packs actuels, ne produisent rien : ils serviront aux packs ajoutés plus tard et à GB-013.
  - Limites connues : `flagBlue1/2` (platformer-redux, sans mot d'action) et `spikeball1/2`, `sun1/2` (jumper) ne sont pas reconnus, c'est le prix de la prudence ; les `playerShip1_damage1..3` ne sont pas regroupés (niveaux de dégâts, pas une animation). À vérifier à l'œil par le testeur : `bee-move`, `slime-blue-move`, `p1-walk`, `fire-loop` (via `GET /api/animations`), l'usage réel en jeu vient avec D et E.
- 2026-12-07, **étape D faite** (outils de l'IA et prompts) :
  - `search_assets` (`apps/server/src/agent/asset-tools.ts`) filtre par `pack` (alias de `library`), `theme`, `style`, `view` et `scope` (`theme`, `compatible`, `all`). Avec un thème, la portée par défaut est `compatible` : packs du thème d'abord, puis packs compatibles, jamais les autres sauf `scope: all` ; chaque résultat porte `pack` et `fit`. Les sons, la musique et les polices ne sont jamais masqués (hors thème). Les résultats ajoutent les `animations` des images trouvées (compactes, 12 au plus), `animated: true` ne garde que les images animées et `kind: animation` ne renvoie que des animations (mots français et pluriels acceptés).
  - Nouveaux outils `get_animation` (images, URLs, rectangles, données à coller dans `src/animations.js` et extraits Phaser / Canvas pour `/vendor/gb-anim.js`) et `theme_info` (thème, pack principal, packs compatibles et leur contenu ; description de l'enfant pour un thème inventé).
  - `Project.theme` (nullable, les anciens projets se chargent inchangés) est lu par l'IA (contexte `resolveThemeContext`) ; l'étape E le renseignera depuis l'assistant. Sans thème, tout se comporte comme avant. Les noms de thèmes FR/EN (`wizard:theme.choices.<id>`) sont ajoutés dès maintenant pour les prompts.
  - Prompts `system.md` et `generate.md` (FR/EN) : `{{theme}}`, `{{themePacks}}`, section « Images et animations » avec l'ordre imposé pack du thème, packs compatibles, dessin en code dans le style, et la marche à suivre pour animer à la demande (animation du pack sinon rotation, `scaleX` ou rebond en code, paragraphe 💡 sur les images par seconde). Détail : `docs/CONTRACTS.md` I.6.
