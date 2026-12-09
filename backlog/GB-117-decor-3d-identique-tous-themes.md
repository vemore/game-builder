# GB-117 — Jeu 3D : toujours la même île avec des arbres, quel que soit le thème

- **Type** : Fonctionnel · **Priorité** : Haute · **Statut** : prêt
- **Origine** : test rapide de l'utilisateur, 2026-12-09

## Constat

Un jeu 3D créé avec le thème Ville (ou un autre) génère systématiquement la carte par défaut d'`explore-3d` : une île avec des arbres. Le thème ne change que des détails (slot `tree`, ciel, couleurs) ; le monde reste le même.

## Piste de correction

- Donner à chaque thème 3D un **décor** propre : sol (bitume, sable, neige, herbe...), objets de décor tirés des kits 3D CC0 du thème (bâtiments et routes pour Ville, cactus et rochers pour Désert, etc.) et une forme de carte adaptée (rues en grille pour Ville plutôt qu'une île).
- Remplacer le slot unique `tree` par des slots de décor par rôle (props, grands éléments, sol) remplis par le thème, comme les thèmes 2D (GB-022).
- Vérifier chaque thème 3D sur capture (WebGL logiciel de GB-111) et l'aperçu du thème dans l'assistant.
