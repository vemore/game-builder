# GB-066 — Pas de pièce dans les packs scribble (slot coin vide pour scribble-dungeons)

- **Type** : Contenu · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow workflow 4 (2026-12-07)

## Constat

scribble-dungeons n'a aucune image qui ressemble à une pièce (seulement armes, boucliers, coffres) : les jeux au thème Donjon dessiné à la main gardent le dessin du gabarit pour coin.

## Piste de correction

Accepter un objet proche (bourse de scribble-platformer-expansion, compatible hand-drawn) comme pièce empruntée, ou laisser le gabarit.

## Décision (utilisateur, 2026-12-08)

Emprunter la bourse de scribble-platformer-expansion comme pièce.

## Réalisé (2026-12-08)

Scribble Dungeons emprunte la bourse de scribble-platformer-expansion comme pièce (champ `fromPack`). Vérifié sur l'index réel et en jeu (Playwright).
