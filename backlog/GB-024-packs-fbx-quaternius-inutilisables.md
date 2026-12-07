# GB-024 — Packs Quaternius en FBX seul : aucun jeu ne peut les utiliser

- **Type** : Dette · **Priorité** : moyenne · **Statut** : prêt
- **Origine** : workflow GB-022 (2026-12-07)

## Constat

Le gabarit 3D et l'IA ne chargent que du glTF/GLB. 37 packs sur 128 (presque tous les Quaternius d'OpenGameArt) sont en FBX seul : téléchargés et classés mais `usable:false`, donc absents des thèmes et de la compatibilité. Seuls 3 mégakits Quaternius sont en glTF ; `quaternius-rpg-pack` est aussi incertain. Signalé plusieurs fois pendant GB-022.

## Piste de correction

Question ouverte : convertir le FBX en glTF à l'indexation ou au téléchargement (gltf-transform, FBX2glTF, Blender headless dans l'image), remplacer par des sources glTF des mêmes packs, ou ne plus les télécharger dans le profil full ?

## Décisions (réponses de l'utilisateur, 2026-12-07)

- Remplacer chaque pack Quaternius FBX par la version glTF du même pack quand elle existe (source CC0). Sinon, retirer le pack du profil complet.
