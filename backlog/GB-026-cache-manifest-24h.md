# GB-026 — manifest.json mis en cache 24 h par le navigateur alors que l'index change

- **Type** : Bug · **Priorité** : basse · **Statut** : fait
- **Origine** : workflow GB-022 (2026-12-07)

## Constat

La route statique envoie `Cache-Control: public, max-age=86400` pour tout /assets, manifest.json compris. Avec l'amorçage en arrière-plan le manifest change après le premier téléchargement complet : un jeu ouvert dans le même navigateur dans les 24 h peut garder l'ancien manifest de départ (4,8 Mo).

## Piste de correction

`no-cache` (ou max-age court avec ETag) pour manifest.json, packs.json et heroes.json uniquement ; garder le cache long pour les fichiers des packs.

Fait (2026-12-07) : les fichiers d'index à la racine de /assets (manifest, packs, heroes, animations : `*.json` sans sous-dossier) sont servis en `Cache-Control: no-cache` (ETag, 304 bon marché) ; la copie gzip du manifest, envoyée en flux, a son propre ETag faible et répond 304 sur `If-None-Match`. Les fichiers des packs gardent `max-age=86400`. Test ajouté (packs.test.ts).
