# GB-024 — Packs Quaternius en FBX seul : aucun jeu ne peut les utiliser

- **Type** : Dette · **Priorité** : moyenne · **Statut** : fait
- **Origine** : workflow GB-022 (2026-12-07)

## Constat

Le gabarit 3D et l'IA ne chargent que du glTF/GLB. 37 packs sur 128 (presque tous les Quaternius d'OpenGameArt) sont en FBX seul : téléchargés et classés mais `usable:false`, donc absents des thèmes et de la compatibilité. Seuls 3 mégakits Quaternius sont en glTF ; `quaternius-rpg-pack` est aussi incertain. Signalé plusieurs fois pendant GB-022.

## Piste de correction

Question ouverte : convertir le FBX en glTF à l'indexation ou au téléchargement (gltf-transform, FBX2glTF, Blender headless dans l'image), remplacer par des sources glTF des mêmes packs, ou ne plus les télécharger dans le profil full ?

## Décisions (réponses de l'utilisateur, 2026-12-07)

- Remplacer chaque pack Quaternius FBX par la version glTF du même pack quand elle existe (source CC0). Sinon, retirer le pack du profil complet.

## Avancement (2026-12-07)

Fait. Le constat restait vrai : 33 packs Quaternius (et non 37 : 4 autres packs FBX/OBJ sont des Kenney) étaient `usable:false`. Pour chacun, la page `quaternius.com` du pack a été lue (licence CC0 et formats annoncés).

- **Remplacés : 0.** Cinq packs ont une version glTF officielle CC0 (Animated Mech, Cute Monsters, Pirate Kit, RPG Characters, Spaceships), mais seulement dans un dossier Google Drive : l'API de téléchargement répond « Quota exceeded » à un client anonyme (testé sur plusieurs fichiers glTF), et drive.google.com n'est pas dans la liste d'hôtes autorisés. Les autres sources glTF sont des pages itch.io (session et jeton, pas de lien stable). Le miroir OpenGameArt ne contient que le FBX. Pas de téléchargement vérifiable ni reproductible, donc pas de remplacement.
- **Retirés : 33**, de `sources.json` (dont 16 du profil `starter`) et de `checksums.lock.json` : 414 Mo de téléchargement en moins. Restent 5 packs Quaternius, tous glTF/GLB (4 MegaKits et la Universal Animation Library), gardés par un test (`sources.test.mjs`).
- Instance déployée : dossiers `data/assets/quaternius-*` des 33 packs supprimés (l'indexeur lit le disque), réindexation faite par le conteneur : 128 -> 95 packs, 37 -> 4 packs inutilisables (les 4 restants sont des Kenney, hors périmètre), 5 -> 0 packs incertains, 45 thèmes inchangés.
- Pour rajouter un jour un pack Quaternius : il faut une source glTF directe en HTTPS sur un hôte autorisé ; voir `assets-tools/README.md`.
