# GB-067 — Thème Désert Shooter sans pièce propre, emprunt à Monochrome Pirates

- **Type** : Donnée · **Priorité** : Basse · **Statut** : à affiner
- **Origine** : workflow workflow 4 (2026-12-07)

## Constat

kenney-desert-shooter-pack n'a pas de sprite de pièce net (seulement de petites lampes ou tuiles de lumière 225-228 dans PNG/Tiles/Tiles) : le thème Désert pixel-art prend sa pièce dans kenney-monochrome-pirates, peu adaptée au désert.

## Piste de correction

Choisir à l'œil une tuile proche d'une pièce, ou en composer une à partir des tuiles clé et coffre, l'ajouter comme coin dans PACK_ROLE_ITEMS['kenney-desert-shooter-pack'], ou accepter le coffre comme objet à ramasser.

## Questions ouvertes

- Quelle tuile retenir ?
