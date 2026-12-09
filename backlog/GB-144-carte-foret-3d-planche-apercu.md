# GB-144 — Carte de thème Forêt 3D : une planche d'aperçu Kenney au lieu d'une scène

- **Type** : Contenu · **Priorité** : Basse · **Statut** : à affiner
- **Origine** : test Chrome de GB-115, 2026-12-09

## Constat

Sur l'étape Thème d'un nouveau jeu 3D (Exploration 3D, Cartoon 3D), la carte « Forêt » a montré à un moment une grande planche de vignettes de plusieurs centaines de modèles avec le logo Kenney (une image d'aperçu de pack entier, illisible à la taille d'une carte) au lieu d'un objet isolé. Les autres cartes tournent entre des objets seuls (clôture, rocher, arbre). Vu une seule fois : les images listées par `GET /api/themes` pour `forest` sont des aperçus d'objets (`kenney-mini-forest/Previews/...`), donc la planche vient d'ailleurs (image de repli ou aperçu d'un pack voisin, `kenney-nature-kit` ou `kenney-survival-kit`).

## Piste de correction

Retrouver d'où vient l'image (recharger la page des thèmes plusieurs fois, lire le `src` de la carte), puis exclure les aperçus de planche (grande image, beaucoup d'objets) de la rotation des cartes 3D.
