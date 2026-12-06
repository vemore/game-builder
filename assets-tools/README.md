# assets-tools : bibliothèques d'assets CC0

Scripts Node (sans dépendance obligatoire) qui téléchargent des bibliothèques d'assets **CC0 uniquement** dans `data/assets/` (dossier partagé par tous les projets, ignoré par git) et produisent l'index `data/assets/manifest.json` (schéma `AssetManifest` de `packages/shared`).

## Utilisation

```bash
node assets-tools/src/download.mjs --profile starter   # ~260 Mo à télécharger, ~330 Mo sur disque
node assets-tools/src/download.mjs --profile full      # ~1 Go à télécharger
node assets-tools/src/index.mjs                        # écrit manifest.json, packs.json, CREDITS.md, _thumbs/
npm run test:assets-tools                              # tests (extracteur zip, sources, tags)
```

Options de `download.mjs` : `--only <id>` (répétable), `--list`, `--dry-run`, `--force`, `--keep-zips`, `--update-lock`, `--concurrency N`.
Option de `index.mjs` : `--no-thumbs`, `--thumb-size 128`, `--no-validate`.

Les miniatures utilisent `sharp` (dépendance optionnelle : `npm install --prefix assets-tools`). Sans lui, l'index est produit sans miniatures.
Variables d'environnement `GAME_BUILDER_DATA_DIR`, `GB_DATA_DIR` ou `DATA_DIR` : changent le dossier `data/` (dans le conteneur, `DATA_DIR=/data` est déjà défini).

## Fonctionnement

- `sources.json` : liste curatée (id, nom, auteur, page, licence, type, tags, taille approximative, profil `starter` ou `full`). Une licence autre que `CC0` fait échouer le chargement.
- Chaque pack est récupéré depuis sa page **OpenGameArt**, miroir officiel CC0 des packs Kenney et Quaternius publié par les auteurs eux-mêmes. `kenney.nl` refuse les clients non navigateur (HTTP 403) et nous n'usurpons pas un navigateur : il n'est donc pas utilisé. Le script **revérifie le badge CC0 de la page** avant de télécharger, puis résout l'URL du zip à l'exécution.
- Téléchargement : idempotent (fichier `_pack.json` par pack), reprenable (`.part` + requête `Range`), contrôle de taille (`Content-Length`) et SHA-256 enregistré dans `checksums.lock.json` (premier usage : on enregistre ; ensuite un changement en amont est refusé sans `--update-lock`). Hôtes autorisés : `opengameart.org`, `kenney.nl`, `quaternius.com`, en HTTPS uniquement.
- Extraction sûre (`src/lib/zip.mjs`) : refus des chemins absolus, des `..`, des liens symboliques et des entrées chiffrées ; limites de taille ; contrôle CRC32 ; fichiers exécutables ou scripts ignorés. Pour les packs 3D, les sources d'édition (`.blend`...) et les formats dupliqués sont écartés (on garde glb/gltf, sinon fbx, sinon obj).
- Index : un format de modèle par pack, textures des packs 3D non indexées séparément, durée des sons (`ogg`, `wav`), dimensions des images, tags dérivés du pack, des dossiers et du nom de fichier. Miniatures (128 px max, uniquement pour les images plus grandes) dans `data/assets/_thumbs/<path>.png`.

## Index des héros (GB-002)

`index.mjs` écrit aussi `data/assets/heroes.json` (schéma `HeroIndex` de `packages/shared`) : une entrée par personnage jouable, avec ses animations (2D) ou son modèle glTF (3D), les vues compatibles (`side`, `topdown`, `3d`), des noms lisibles FR/EN et des tags. Les règles de regroupement et les noms sont dans `src/lib/heroes.mjs` (testé par `test/heroes.test.mjs`) ; pour ajouter un pack de personnages : l'ajouter à `sources.json` (profil `starter`), le décrire dans `heroes.mjs`, puis `npm run assets:setup`. Les packs Quaternius de l'OpenGameArt sont en FBX : ils ne sont pas indexés comme héros (le gabarit 3D charge du glTF).

## Sources et licences

| Source                                              | Statut                                                                               |
| --------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Kenney (2D, interface, sons, kits 3D)               | Inclus, CC0 1.0                                                                      |
| Quaternius (personnages, nature, villages low-poly) | Inclus, CC0 1.0                                                                      |
| OpenGameArt (boucles musicales)                     | Inclus, uniquement les pages marquées CC0 (vérifié à chaque téléchargement)          |
| Poly Pizza                                          | Non inclus : l'API exige une clé et il n'y a pas de téléchargement stable sans clé.  |
| Freesound                                           | Non inclus : l'API exige une clé. Les sons Kenney et OpenGameArt couvrent le besoin. |

CC0 n'impose aucune attribution, mais `data/assets/CREDITS.md` (généré) liste les auteurs. Ne jamais ajouter un pack dont la licence n'est pas CC0 (CC-BY, CC-BY-SA et GPL sont exclus). Les assets téléchargés ne sont jamais commités.
