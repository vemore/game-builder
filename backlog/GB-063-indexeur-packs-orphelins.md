# GB-063 — L'indexeur indexe les dossiers de packs absents de sources.json

- **Type** : Dette · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow workflow 4 (2026-12-07)

## Constat

assets-tools/src/index.mjs liste tout dossier de data/assets contenant un _pack.json, même si sources.json ne le déclare plus (repli sur le fichier marqueur). Après retrait d'un pack de sources.json, il reste dans le manifest et l'index tant que le dossier n'est pas supprimé à la main (33 dossiers Quaternius supprimés à la main sur l'instance déployée).

## Piste de correction

Avertir des packs orphelins dans index.mjs, ou ignorer (ou purger via option explicite) les dossiers absents de sources.json. Vérifier d'abord que les tests d'index, qui fabriquent de faux packs, passent encore.

## Décision (utilisateur, 2026-12-08)

Ignorer les dossiers absents de sources.json avec un avertissement, et ajouter une option explicite de purge. Aucune suppression sans cette option.

## Réalisé (2026-12-08)

L'indexeur ignore les dossiers absents de `sources.json` (avertissement « Orphan pack »), suppression seulement avec `--purge-orphans`, option `--sources` pour les tests. Vérifié par test dédié.
