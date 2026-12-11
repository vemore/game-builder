# assets-tools : bibliothèques d'assets CC0

Scripts Node (sans dépendance obligatoire) qui téléchargent des bibliothèques d'assets **CC0 uniquement** dans `data/assets/` (dossier partagé par tous les projets, ignoré par git) et produisent l'index `data/assets/manifest.json` (schéma `AssetManifest` de `packages/shared`).

## Utilisation

```bash
node assets-tools/src/download.mjs --profile starter   # ~160 Mo à télécharger, ~240 Mo sur disque
node assets-tools/src/download.mjs --profile full      # ~600 Mo à télécharger, ~700 Mo sur disque
node assets-tools/src/index.mjs                        # écrit manifest.json, packs.json, CREDITS.md, _thumbs/
npm run test:assets-tools                              # tests (extracteur zip, sources, tags)
```

Options de `download.mjs` : `--only <id>` (répétable), `--list`, `--dry-run`, `--force`, `--keep-zips`, `--update-lock`, `--concurrency N`.
Option de `index.mjs` : `--composites <dossier>` (descriptions d'éléments composés, `assets-tools/composites/` par défaut), `--recipes <dossier>` (recettes d'assemblage, `assets-tools/recipes/` par défaut), `--no-thumbs`, `--thumb-size 128`, `--no-validate`, `--purge-orphans`, `--sources <fichier>` (autre liste de packs que `sources.json`, pour les tests).

Option de `download.mjs` en plus : `--report <fichier>` (résumé JSON : installés, déjà présents, échecs).

Les miniatures utilisent `sharp` (dépendance optionnelle : `npm install --prefix assets-tools`). Sans lui, l'index est produit sans miniatures.
Variables d'environnement `GAME_BUILDER_DATA_DIR`, `GB_DATA_DIR` ou `DATA_DIR` : changent le dossier `data/` (dans le conteneur, `DATA_DIR=/data` est déjà défini).

## Fonctionnement

- `sources.json` : liste curatée (id, nom, auteur, page, licence, type, tags, taille approximative, profil `starter` ou `full`). Une licence autre que `CC0` fait échouer le chargement.
- Chaque pack est récupéré depuis sa page **OpenGameArt**, miroir officiel CC0 des packs Kenney et Quaternius publié par les auteurs eux-mêmes. `kenney.nl` refuse les clients non navigateur (HTTP 403) et nous n'usurpons pas un navigateur : il n'est donc pas utilisé. Le script **revérifie le badge CC0 de la page** avant de télécharger, puis résout l'URL du zip à l'exécution.
- Téléchargement : idempotent (fichier `_pack.json` par pack), reprenable (`.part` + requête `Range`), contrôle de taille (`Content-Length`) et SHA-256 enregistré dans `checksums.lock.json` (premier usage : on enregistre ; ensuite un changement en amont est refusé sans `--update-lock`). Hôtes autorisés : `opengameart.org`, `kenney.nl`, `quaternius.com`, en HTTPS uniquement.
- Extraction sûre (`src/lib/zip.mjs`) : refus des chemins absolus, des `..`, des liens symboliques et des entrées chiffrées ; limites de taille ; contrôle CRC32 ; fichiers exécutables ou scripts ignorés. Pour les packs 3D, les sources d'édition (`.blend`...) et les formats dupliqués sont écartés (on garde glb/gltf, sinon fbx, sinon obj).
- Index : un format de modèle par pack, textures des packs 3D non indexées séparément, durée des sons (`ogg`, `wav`), dimensions des images, tags dérivés du pack, des dossiers et du nom de fichier. Miniatures (128 px max, uniquement pour les images plus grandes) dans `data/assets/_thumbs/<path>.png`.

## Éléments composés (GB-100)

`assets-tools/composites/<pack>.json` décrit à la main des objets qui couvrent plusieurs tuiles d'une planche (voitures de Roguelike Modern City : tuiles de 16 px séparées par 1 px). L'indexeur les assemble en `data/assets/<pack>/_composed/<id>.png`, les ajoute au manifest (tag `composed`), aux héros et à `composites.json`. Un fichier curé est prioritaire sur celui du job de vision du serveur (`data/assets/_composites/<pack>.json`) et devient sans effet si `sheet.sha256` change. Pour écrire ou compléter un fichier curé à partir d'un passage du job de vision : `npm run compose-packs -w @game-builder/server -- --only <pack> --review <dossier> --promote [--accept id,id]` (relire d'abord les images). Voir [docs/CONTRACTS.md](../docs/CONTRACTS.md) section I.8.

## Recettes d'assemblage (GB-136, GB-137)

`assets-tools/recipes/<pack>.json` décrit à la main, sans modèle, deux autres façons de composer un élément : des **personnages faits de parties séparées** (Monster Builder, Shape Characters : fichiers PNG du pack posés les uns par rapport aux autres par des ancres, une variante par couleur, les jetons de couleur `{c}`, `{b}`, `{h}` garantissant que le corps, les membres et les détails partagent la même couleur) et des **bâtiments faits de tuiles** (Tiny Town : un style = un toit et un mur assortis, des tailles impaires en largeur, toit sur deux rangées avec pignon et cheminée, porte au milieu, fenêtres alignées), des **façades** (RPG Urban, GB-163 : toit plat en 9 tuiles, façade découpée en bandes de pixels de la planche, corniches, fenêtres et porte posées par-dessus, 1 ou 2 étages) et des **animations de marche** des personnages (GB-164 : `poses.walk` décale des calques nommés, l'indexeur assemble la pose debout et chaque pas sur un même cadre, `_composed/<id>-walk<N>.png`, et le héros reçoit `frames.walk`). Les deux packs de personnages ont aussi un second « air » par couleur (visage, yeux, bouche, pose des mains). L'indexeur assemble le tout en `data/assets/<pack>/_composed/<id>.png` avec les autres éléments composés (les recettes d'abord), puis manifest, héros et `composites.json` suivent. Un fichier invalide ou une recette dont la planche a changé est ignoré avec un avertissement ; un élément dont un fichier manque est laissé de côté. Pour voir le résultat : `npm run assets:index` puis `npm run smoke:composites -- --out <dossier> --packs <pack>` (captures à regarder). Format : [docs/CONTRACTS.md](../docs/CONTRACTS.md) section I.8. Tests : `test/recipes-index.test.mjs`.

## Index des packs (GB-022)

`index.mjs` écrit `data/assets/packs.json` (version 2, schéma `PackIndexSchema` de `packages/shared/src/themes.ts`) : pour chaque pack, son style, ses thèmes (liste fermée `THEME_IDS`), sa vue (`side`, `topdown`, `3d`, `ui`), sa résolution (`tiny` à `large`), son contenu, son rôle (`theme`, `support`, `ui`, `audio`, `font`), s'il est utilisable (3D : seulement glTF/GLB), sa somme de contrôle et les packs compatibles, puis les thèmes (style x thème) qui en découlent. Le classement par les noms est dans `src/lib/pack-names.mjs` (testé par `test/pack-names.test.mjs`) ; la passe vision (étape B du plan `docs/plans/GB-022.md`) le complète côté serveur. Un pack au classement incertain est signalé (`classification.uncertain`, `GET /api/packs?uncertain=1`) ; on le corrige par un champ `classify` dans `sources.json` (`styles`, `themes`, `views`, `usable`, `role`).

`index.mjs` écrit aussi `animations.json` (schéma `AnimationIndexSchema`, `packages/shared/src/animations.ts`) : toutes les animations de tous les packs (suites numérotées, images `nom_a` / `nom_b`, paires `base` + `base_move`, atlas Kenney XML / TXT et TexturePacker JSON, planches sans atlas découpées par `apps/server/src/assets/sprite-sheet.ts`), avec images, cadence par défaut et boucle. Les règles de regroupement (prudentes : les variantes `cloud1..8`, `bush1..4` ne sont pas des animations) sont dans `groupAnimations` (module partagé pur, réutilisable par GB-013) ; la lecture des atlas dans `src/lib/atlas.mjs`. `packs.json` donne le nombre d'animations par pack. Format et règles : `docs/CONTRACTS.md` I.5. Tests : `test/animations-index.test.mjs`, `test/gb-anim.test.mjs` (lecteur de jeu `templates/_shared/gb-anim.js`).

`index.mjs` écrit aussi `manifest.json.gz`, copie gzip servie aux jeux (le manifest du profil complet pèse plusieurs Mo).

### Profil complet dans le conteneur

Le conteneur télécharge lui-même les packs (`deploy/start.mjs`, variable `GB_ASSETS_PROFILE=full`) : voir [deploy/README.md](../deploy/README.md). Le fichier de verrouillage `checksums.lock.json` (dépôt) reste la référence ; quand il n'est pas inscriptible (conteneur en lecture seule) ou avec `GB_ASSETS_LOCK=data`, les nouveaux hashes vont dans `data/assets/_downloads/checksums.local.json` et un hash qui contredit le verrou du dépôt est toujours refusé. Pour ajouter des packs à `sources.json` : lancer une fois `node assets-tools/src/download.mjs --only <id>` sur la machine de développement (en dehors du conteneur) et commiter les nouvelles lignes de `checksums.lock.json`.

## Index des héros (GB-002)

`index.mjs` écrit aussi `data/assets/heroes.json` (schéma `HeroIndex` de `packages/shared`) : une entrée par personnage jouable, avec ses animations (2D) ou son modèle glTF (3D), les vues compatibles (`side`, `topdown`, `3d`), des noms lisibles FR/EN et des tags. Les règles de regroupement et les noms sont dans `src/lib/heroes.mjs` (testé par `test/heroes.test.mjs`) ; pour ajouter un pack de personnages : l'ajouter à `sources.json` (profil `starter`), le décrire dans `heroes.mjs`, puis `npm run assets:setup`. Les packs qui n'ont que des planches (GB-064 : 1-Bit Pack, Roguelike Modern City, Platformer Art Pixel Redux) donnent des personnages par rectangles : `SHEETS` (`packages/shared/src/pack-roles.ts`) décrit la grille et la couleur de fond opaque de chaque planche, `heroes.mjs` (`SHEET_HEROES`) et `PACK_ROLE_ITEMS` donnent les rectangles `{x, y, w, h}` relevés à l'œil ; rien n'est découpé à l'indexation (`imageRect` / `frameRects` dans `heroes.json`). Les héros 3D viennent donc des packs Kenney (glTF) ; les packs Quaternius en FBX seul ne sont plus dans `sources.json` (voir ci-dessous).

## Packs Quaternius en FBX (GB-024)

Les packs Quaternius de l'OpenGameArt (33 retirés, dont 16 du profil `starter`) sont en FBX seul et les gabarits 3D ne chargent que du glTF : ils étaient téléchargés (414 Mo à télécharger) et classés `usable: false`, sans servir à rien. Ils ont été retirés de `sources.json` (donc des profils `starter` et `full`) et de `checksums.lock.json`. Seuls restent les packs Quaternius livrés en glTF/GLB (4 MegaKits et la Universal Animation Library ; un test le garde).

Remplacement par une version glTF : `quaternius.com` publie en glTF cinq de ces packs (Animated Mech, Cute Monsters, Pirate Kit, RPG Characters, Spaceships), licence CC0 vérifiée sur la page, mais le téléchargement est un dossier Google Drive (hors liste d'hôtes autorisés ; testé le 2026-12-07 : « Quota exceeded » pour un client anonyme, y compris pour les fichiers glTF) ou une page itch.io (session et jeton CSRF, pas de lien stable). Aucun téléchargement vérifiable et reproductible : ces packs sont donc retirés aussi. Pour en rajouter un plus tard : il faut une source glTF directe en HTTPS sur un hôte de la liste (par exemple une page OpenGameArt avec un zip glTF), puis l'ajouter à `sources.json` et à la liste du test `sources.test.mjs`.

Après un retrait de `sources.json`, l'indexeur ignore le dossier `data/assets/<id>/` resté sur le disque et affiche un avertissement `Orphan pack <id>` (GB-063) ; rien n'est supprimé sans demande : `node assets-tools/src/index.mjs --purge-orphans` efface ces dossiers (et leurs miniatures) avant d'indexer.

## Ciels des jeux 3D (GB-062)

`kenney-skyboxes-1` (5 ciels, profil `starter`) et `kenney-skyboxes-space` (5 ciels, profil `full`) sont des PNG équirectangulaires de 4096 x 2048 (`Skyboxes/skybox-*.png`) : jour, matin, nuit, extraterrestre, espace, puis galaxie, nébuleuse, bande, jour et noir de l'espace. Ils ne sont pas dans le manifest (un pack 3D n'indexe que ses modèles) et restent `usable: false`, rôle `support` : le serveur choisit le ciel d'un thème 3D dans `packages/shared/src/skies.ts` (voir `docs/CONTRACTS.md` I.7). Les packs `kenney-animated-characters-3` (FBX) et `kenney-block-pack` (PNG) ont été retirés de `sources.json` et de `checksums.lock.json` : inutilisables par les gabarits.

## Animations choisies à la main et pack de base Pixel Platformer (GB-052, GB-056)

- `kenney-pixel-platformer` (OpenGameArt `pixel-platformer-0`, profil `full`) est le pack de base de la famille Pixel Platformer : c'est le seul à contenir des ennemis (robots, boules, chauves-souris, planche `Tiles/Characters`, 24 px) et des héros (cinq petits astronautes, `heroes.mjs`). Il est compatible avec les extensions Cuisine, Ferme et Usine, qui n'en ont pas : leurs jeux lui empruntent ses ennemis animés (`PACK_ROLE_ITEMS`). Il devient aussi le pack principal du thème pixel art Prairie. Un nouveau téléchargement ajoute sa ligne à `checksums.lock.json` (déjà commitée).
- `classify.animations` dans `sources.json` : pour un pack dont les images sont des tuiles numérotées, liste d'animations choisies à l'œil (`subject`, `action`, `frames` relatifs au pack, `fps` facultatif). Utilisé par `kenney-desert-shooter-pack` (les quatre monstres de `PNG/Enemies/Tiles`). Ces entrées rejoignent `animations.json` (`get_animation`, `search_assets`).

## Textures des glTF (GB-129)

Les MegaKits Quaternius Fantasy Props et Modular Sci-Fi rangent leurs textures dans `Textures/`, alors que leurs `.gltf` les nomment sans chemin. `src/lib/gltf-textures.mjs` (`relinkGltfTextures`, testé par `test/gltf-textures.test.mjs`) réécrit les URI d'image qui ne mènent à aucun fichier en chemin relatif vers l'image du même nom du pack : le téléchargeur l'applique après extraction, l'indexeur à chaque passage (les packs déjà installés sont corrigés), de façon idempotente.

## Packs de support (GB-028)

Un pack peut être déclaré `"classify": { "role": "support" }` dans `sources.json` : il n'est jamais proposé comme thème, mais reste compatible avec les packs de même style et de même vue (donc trouvable par `search_assets` avec le thème du projet) et n'est plus signalé comme incertain. C'est le cas de `kenney-coaster-kit`, `kenney-mini-arena`, `kenney-minigolf-kit` et `kenney-light-masks` (aucun thème naturel dans la liste fermée).

## Sources et licences

| Source                                               | Statut                                                                               |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Kenney (2D, interface, sons, kits 3D)                | Inclus, CC0 1.0                                                                      |
| Quaternius (MegaKits et Universal Animation Library) | Inclus, CC0 1.0, uniquement les packs livrés en glTF/GLB (GB-024)                    |
| OpenGameArt (boucles musicales)                      | Inclus, uniquement les pages marquées CC0 (vérifié à chaque téléchargement)          |
| Poly Pizza                                           | Non inclus : l'API exige une clé et il n'y a pas de téléchargement stable sans clé.  |
| Freesound                                            | Non inclus : l'API exige une clé. Les sons Kenney et OpenGameArt couvrent le besoin. |

CC0 n'impose aucune attribution, mais `data/assets/CREDITS.md` (généré) liste les auteurs. Ne jamais ajouter un pack dont la licence n'est pas CC0 (CC-BY, CC-BY-SA et GPL sont exclus). Les assets téléchargés ne sont jamais commités.
