# GB-067 — Thème Désert Shooter sans pièce propre, emprunt à Monochrome Pirates

- **Type** : Donnée · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow workflow 4 (2026-12-07)

## Constat

kenney-desert-shooter-pack n'a pas de sprite de pièce net (seulement de petites lampes ou tuiles de lumière 225-228 dans PNG/Tiles/Tiles) : le thème Désert pixel-art prend sa pièce dans kenney-monochrome-pirates, peu adaptée au désert.

## Piste de correction

Choisir à l'œil une tuile proche d'une pièce, ou en composer une à partir des tuiles clé et coffre, l'ajouter comme coin dans PACK_ROLE_ITEMS['kenney-desert-shooter-pack'], ou accepter le coffre comme objet à ramasser.

## Décision (utilisateur, 2026-12-08)

Utiliser un objet du pack (coffre ou clé, le plus lisible à l'œil) comme `coin`, au lieu de l'emprunt à Monochrome Pirates.

## Réalisé (2026-12-08)

La pièce du Désert Shooter est sa propre clé (tuile 201 puis 198), choisie à l'œil. Vérifié dans `assets.json` d'un jeu déployé. La lisibilité de la clé à l'écran reste à juger (voir ticket de suivi).
